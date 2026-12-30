import fs from 'node:fs';
import path from 'node:path';
import {
  BIONIC_IMPLANT_CATALOG,
  BIONIC_IMPLANT_IDS,
  BIONIC_STAT_CAPS,
  CRAFT_ITEM_CATEGORIES,
  DISEASE_CATALOG,
  DISEASE_IDS,
  IMMUNITY_BONUS_BED_REST,
  IMMUNITY_BONUS_CLEAN_ROOM,
  IMMUNITY_BONUS_HOSPITAL_BED,
  IMMUNITY_BONUS_VITALS_MONITOR,
  INSPIRED_CREATIVITY_TIER_BOOST,
  MEDICAL_QUALITY_MAX_SAVE_BYTES,
  MEDICINE_CATALOG,
  MEDICINE_TIERS,
  QUALITY_TIERS,
  QUALITY_TIER_CATALOG,
  SURGERY_MAX_SUCCESS_CHANCE,
  computeImmunityGainFactor,
  computeQualityMarketValue,
  computeSurgerySuccessChance,
  createMedicalSupplyPool,
  createRimworldMedicalQualityState,
  createSurgerySupplyPool,
  deserializeMedicalQualityFromSave,
  getColonistBionicBonuses,
  getColonistMedicalDebuffs,
  getMedicalQualityDigest,
  getMedicalQualitySaveBytes,
  performBionicSurgery,
  rollCraftQualityWithEngraving,
  serializeMedicalQualityForSave,
  stepMedicalQualityDaily,
  tendColonistDisease,
  triggerDiseaseOutbreak,
  type BionicImplantId,
  type CraftQualityTier,
  type DiseaseId,
} from '../src/game/systems/rimworldMedicalQuality';

const SNAKE_CASE_REGEX = /\b[a-z][a-z0-9]*_[a-z0-9_]+\b/;

function utf8Bytes(str: string): number {
  return new TextEncoder().encode(str).length;
}

export function runWave61RimworldMedQualTests(): {
  passed: boolean;
  assertions: number;
  summary: string;
} {
  let assertions = 0;
  const failures: string[] = [];

  const check = (cond: boolean, label: string): void => {
    assertions += 1;
    if (!cond) {
      failures.push(`FAIL: ${label}`);
    }
  };

  const originalRandom = Math.random;
  Math.random = () => {
    throw new Error('Non-seeded RNG call detected during Wave 61 Medical & Quality tests!');
  };

  try {
    // =========================================================================
    // 1. Catalog Integrity: 5 Diseases, 3 Medicines, 6 Bionics, 7 Quality Tiers
    // =========================================================================
    check(DISEASE_IDS.length === 5, 'Exactly 5 RimWorld diseases defined');
    check(
      DISEASE_IDS.join(',') === 'plague,malaria,flu,gut_worms,muscle_parasites',
      'Exact 5 disease IDs match specification'
    );
    check(
      DISEASE_CATALOG.plague.lethal &&
        DISEASE_CATALOG.plague.lethalThreshold === 1.0 &&
        DISEASE_CATALOG.malaria.lethal &&
        DISEASE_CATALOG.malaria.lethalThreshold === 1.0 &&
        DISEASE_CATALOG.flu.lethal &&
        DISEASE_CATALOG.flu.lethalThreshold === 1.0,
      'Plague, Malaria, and Flu are genuinely lethal at severity >= 1.0'
    );
    check(
      !DISEASE_CATALOG.gut_worms.lethal &&
        DISEASE_CATALOG.gut_worms.lethalThreshold === null &&
        !DISEASE_CATALOG.muscle_parasites.lethal &&
        DISEASE_CATALOG.muscle_parasites.lethalThreshold === null,
      'Gut Worms and Muscle Parasites are non-lethal chronic parasites'
    );

    const severityRates = new Set(DISEASE_IDS.map((id) => DISEASE_CATALOG[id].baseSeverityPerDay));
    check(severityRates.size === 5, 'All 5 diseases have distinct daily severity progression rates');
    check(
      DISEASE_CATALOG.plague.baseSeverityPerDay > DISEASE_CATALOG.malaria.baseSeverityPerDay &&
        DISEASE_CATALOG.malaria.baseSeverityPerDay > DISEASE_CATALOG.flu.baseSeverityPerDay,
      'Lethal severity progression orders authentically: Plague > Malaria > Flu'
    );

    check(MEDICINE_TIERS.length === 3, 'Exactly 3 medicine tiers defined');
    check(MEDICINE_CATALOG.herbal.potency === 0.70, 'Herbal Medicine potency is exactly 0.70x');
    check(MEDICINE_CATALOG.industrial.potency === 1.00, 'Industrial Medicine potency is exactly 1.00x');
    check(MEDICINE_CATALOG.glitterworld.potency === 1.45, 'Glitterworld Medicine potency is exactly 1.45x');

    check(IMMUNITY_BONUS_HOSPITAL_BED === 0.11, 'Hospital Bed immunity bonus is +11%');
    check(IMMUNITY_BONUS_VITALS_MONITOR === 0.07, 'Vitals Monitor immunity bonus is +7%');
    check(IMMUNITY_BONUS_CLEAN_ROOM === 0.06, 'Clean Room immunity bonus is +6%');
    check(IMMUNITY_BONUS_BED_REST === 0.10, 'Bed Rest immunity bonus is +10%');

    check(BIONIC_IMPLANT_IDS.length === 6, 'Exactly 6 bionic organ implants defined');
    check(
      BIONIC_IMPLANT_IDS.join(',') ===
        'bionic_heart,bionic_spine,bionic_eyes,bionic_arm,bionic_leg,archotech_neural_core',
      'Exact 6 bionic implant IDs match specification'
    );

    check(QUALITY_TIERS.length === 7, 'Exactly 7 RimWorld quality tiers defined');
    check(
      QUALITY_TIERS.join(',') === 'awful,poor,normal,good,excellent,masterwork,legendary',
      'Exact 7 quality tier IDs match specification'
    );

    // =========================================================================
    // 2. Disease & Immunity Race: Untreated Lethal Plague vs Hospital Survival
    // =========================================================================
    const untreatedPlagueState = createRimworldMedicalQualityState(61001, 1, 'Ironvale');
    const pOutbreak = triggerDiseaseOutbreak(untreatedPlagueState, {
      colonistId: 'col-1',
      colonistName: 'Bram Mercer',
      diseaseId: 'plague',
      day: 1,
      ageYears: 32,
    });
    check(pOutbreak.ok && pOutbreak.caseRecord !== null, 'Plague outbreak starts cleanly');

    // Duplicate same disease on same colonist rejected
    const dupOutbreak = triggerDiseaseOutbreak(untreatedPlagueState, {
      colonistId: 'col-1',
      colonistName: 'Bram Mercer',
      diseaseId: 'plague',
      day: 1,
    });
    check(!dupOutbreak.ok, 'Duplicate active Plague on same colonist is rejected');

    // Advance untreated Plague with zero tending and zero bed rest
    let plagueFatal = false;
    let plagueFatalDay = 0;
    for (let d = 0; d < 5; d += 1) {
      const step = stepMedicalQualityDaily(untreatedPlagueState, {
        defaultCare: { inBedRest: false, inHospitalBed: false, hasVitalsMonitor: false, cleanRoom: false },
      });
      if (step.fatalColonistIds.includes('col-1')) {
        plagueFatal = true;
        plagueFatalDay = step.day;
        check(
          step.fatalCases[0].severityAtDeath === 1.0 && step.fatalCases[0].immunityAtDeath < 1.0,
          'Untreated Plague kills strictly when severity hits 1.0 while immunity < 1.0'
        );
        break;
      }
    }
    check(plagueFatal && plagueFatalDay <= 4, 'Untreated Plague is genuinely lethal (zero nerfs)');
    check(
      untreatedPlagueState.activeCases.length === 0 &&
        untreatedPlagueState.stats.totalFatalities === 1 &&
        untreatedPlagueState.fatalities.length === 1,
      'Fatal Plague removes active case and records fatality telemetry'
    );

    // Now test Tended Plague in Hospital Bed + Vitals Monitor + Clean Room + Bed Rest
    const hospitalPlagueState = createRimworldMedicalQualityState(61001, 1, 'Ironvale');
    const medPool = createMedicalSupplyPool({ herbal: 5, industrial: 6, glitterworld: 3 });
    triggerDiseaseOutbreak(hospitalPlagueState, {
      colonistId: 'col-2',
      colonistName: 'Elena Vance',
      diseaseId: 'plague',
      day: 1,
      ageYears: 32,
    });

    let plagueCured = false;
    for (let d = 0; d < 5; d += 1) {
      const tend = tendColonistDisease(hospitalPlagueState, {
        colonistId: 'col-2',
        diseaseId: 'plague',
        medicineTier: 'industrial',
        doctorSkill: 12,
        doctorName: 'Dr. Sera Lin',
        inHospitalBed: true,
        hasVitalsMonitor: true,
        cleanRoom: true,
        medicineStock: medPool,
      });
      if (d === 0) {
        check(tend.ok && tend.medicineConsumed && tend.tendQuality >= 0.70, 'Industrial tend by skill-12 doc in full hospital succeeds with high quality');
      }
      const step = stepMedicalQualityDaily(hospitalPlagueState, {
        careByColonist: {
          'col-2': {
            inBedRest: true,
            inHospitalBed: true,
            hasVitalsMonitor: true,
            cleanRoom: true,
          },
        },
      });
      if (step.fatalColonistIds.includes('col-2')) {
        break;
      }
      if (step.curedColonistIds.includes('col-2')) {
        plagueCured = true;
        break;
      }
    }
    check(plagueCured, 'Tended Plague patient in Hospital Bed + Vitals Monitor + Clean Room + Bed Rest survives and cures');
    check(
      hospitalPlagueState.stats.totalCured === 1 &&
        hospitalPlagueState.stats.totalFatalities === 0 &&
        medPool.industrial < 6,
      'Cured Plague increments cured stats and consumes real Industrial Medicine stock'
    );

    // =========================================================================
    // 3. All 5 Diseases: Malaria, Flu (Lethal), Gut Worms & Muscle Parasites
    // =========================================================================
    // Untreated Malaria -> lethal
    const malariaState = createRimworldMedicalQualityState(61002, 1, 'Sunspire');
    triggerDiseaseOutbreak(malariaState, { colonistId: 'm-1', colonistName: 'Kael Rook', diseaseId: 'malaria' });
    const malariaStep = stepMedicalQualityDaily(malariaState, { days: 5 });
    check(malariaStep.fatalColonistIds.includes('m-1'), 'Untreated Malaria is genuinely lethal');

    // Tended Malaria with Glitterworld + Hospital -> survives
    const malariaSavedState = createRimworldMedicalQualityState(61002, 1, 'Sunspire');
    const malariaMeds = createMedicalSupplyPool({ glitterworld: 5 });
    triggerDiseaseOutbreak(malariaSavedState, { colonistId: 'm-2', colonistName: 'Toby Reed', diseaseId: 'malaria' });
    let malariaSaved = false;
    for (let i = 0; i < 6; i += 1) {
      tendColonistDisease(malariaSavedState, {
        colonistId: 'm-2',
        medicineTier: 'glitterworld',
        doctorSkill: 10,
        inHospitalBed: true,
        hasVitalsMonitor: true,
        cleanRoom: true,
        medicineStock: malariaMeds,
      });
      const st = stepMedicalQualityDaily(malariaSavedState, {
        defaultCare: { inBedRest: true, inHospitalBed: true, hasVitalsMonitor: true, cleanRoom: true },
      });
      if (st.curedColonistIds.includes('m-2')) {
        malariaSaved = true;
        break;
      }
    }
    check(malariaSaved, 'Tended Malaria with Glitterworld Medicine and Hospital survives');

    // Untreated Flu -> lethal
    const fluState = createRimworldMedicalQualityState(61003, 1, 'Frosthold');
    triggerDiseaseOutbreak(fluState, { colonistId: 'f-1', colonistName: 'Nora Vale', diseaseId: 'flu' });
    const fluStep = stepMedicalQualityDaily(fluState, { days: 6 });
    check(fluStep.fatalColonistIds.includes('f-1'), 'Untreated Flu is genuinely lethal');

    // Tended Flu with Herbal + Hospital + Bed Rest -> survives
    const fluSavedState = createRimworldMedicalQualityState(61003, 1, 'Frosthold');
    const fluMeds = createMedicalSupplyPool({ herbal: 8 });
    triggerDiseaseOutbreak(fluSavedState, { colonistId: 'f-2', colonistName: 'Owen Moss', diseaseId: 'flu' });
    let fluSaved = false;
    for (let i = 0; i < 7; i += 1) {
      tendColonistDisease(fluSavedState, {
        colonistId: 'f-2',
        medicineTier: 'herbal',
        doctorSkill: 12,
        inHospitalBed: true,
        cleanRoom: true,
        medicineStock: fluMeds,
      });
      const st = stepMedicalQualityDaily(fluSavedState, {
        defaultCare: { inBedRest: true, inHospitalBed: true, cleanRoom: true },
      });
      if (st.curedColonistIds.includes('f-2')) {
        fluSaved = true;
        break;
      }
    }
    check(fluSaved, 'Tended Flu with Herbal Medicine and Hospital Bed Rest survives');

    // Gut Worms: non-lethal even untreated for 10 days, doubles hunger, clears with tending
    const gwState = createRimworldMedicalQualityState(61004, 1, 'Meadowbrook');
    triggerDiseaseOutbreak(gwState, { colonistId: 'g-1', colonistName: 'Mira Holt', diseaseId: 'gut_worms' });
    const gwUntreated = stepMedicalQualityDaily(gwState, { days: 10 });
    check(gwUntreated.fatalColonistIds.length === 0, 'Untreated Gut Worms is never lethal');
    const gwDebuffs = getColonistMedicalDebuffs(gwState, 'g-1');
    check(
      gwDebuffs.hungerRateMultiplier >= 1.80 && gwDebuffs.pain > 0.10,
      'Gut Worms inflicts severe hunger rate multiplier and abdominal pain'
    );
    const gwMeds = createMedicalSupplyPool({ industrial: 6 });
    let gwCured = false;
    for (let i = 0; i < 5; i += 1) {
      tendColonistDisease(gwState, {
        colonistId: 'g-1',
        medicineTier: 'industrial',
        doctorSkill: 12,
        inHospitalBed: true,
        medicineStock: gwMeds,
      });
      const st = stepMedicalQualityDaily(gwState, { defaultCare: { inBedRest: true } });
      if (st.curedColonistIds.includes('g-1')) {
        gwCured = true;
        break;
      }
    }
    check(gwCured, 'Gut Worms clears after repeated quality tending');

    // Muscle Parasites: non-lethal, severe moving + manipulation penalties, clears with tending
    const mpState = createRimworldMedicalQualityState(61005, 1, 'Meadowbrook');
    triggerDiseaseOutbreak(mpState, { colonistId: 'mp-1', colonistName: 'Dax Sterling', diseaseId: 'muscle_parasites' });
    const mpUntreated = stepMedicalQualityDaily(mpState, { days: 8 });
    check(mpUntreated.fatalColonistIds.length === 0, 'Untreated Muscle Parasites is never lethal');
    const mpDebuffs = getColonistMedicalDebuffs(mpState, 'mp-1');
    check(
      mpDebuffs.movingPenalty >= 0.20 && mpDebuffs.manipulationPenalty >= 0.20 && mpDebuffs.pain >= 0.20,
      'Muscle Parasites inflicts major moving, manipulation, and pain debuffs'
    );
    const mpMeds = createMedicalSupplyPool({ glitterworld: 5 });
    let mpCured = false;
    for (let i = 0; i < 5; i += 1) {
      tendColonistDisease(mpState, {
        colonistId: 'mp-1',
        medicineTier: 'glitterworld',
        doctorSkill: 14,
        inHospitalBed: true,
        medicineStock: mpMeds,
      });
      const st = stepMedicalQualityDaily(mpState, { defaultCare: { inBedRest: true } });
      if (st.curedColonistIds.includes('mp-1')) {
        mpCured = true;
        break;
      }
    }
    check(mpCured, 'Muscle Parasites clears after repeated Glitterworld tending');

    // =========================================================================
    // 4. Medicine Tiers, Immunity Modifiers & Zero-Freebie Medicine Stock
    // =========================================================================
    const medCompareA = createRimworldMedicalQualityState(61010, 1);
    const medCompareB = createRimworldMedicalQualityState(61010, 1);
    const medCompareC = createRimworldMedicalQualityState(61010, 1);
    triggerDiseaseOutbreak(medCompareA, { colonistId: 'c1', diseaseId: 'malaria' });
    triggerDiseaseOutbreak(medCompareB, { colonistId: 'c1', diseaseId: 'malaria' });
    triggerDiseaseOutbreak(medCompareC, { colonistId: 'c1', diseaseId: 'malaria' });

    const tHerbal = tendColonistDisease(medCompareA, {
      colonistId: 'c1',
      medicineTier: 'herbal',
      doctorSkill: 12,
      inHospitalBed: true,
      cleanRoom: true,
    });
    const tIndustrial = tendColonistDisease(medCompareB, {
      colonistId: 'c1',
      medicineTier: 'industrial',
      doctorSkill: 12,
      inHospitalBed: true,
      cleanRoom: true,
    });
    const tGlitter = tendColonistDisease(medCompareC, {
      colonistId: 'c1',
      medicineTier: 'glitterworld',
      doctorSkill: 12,
      inHospitalBed: true,
      cleanRoom: true,
    });
    check(
      tHerbal.tendQuality < tIndustrial.tendQuality && tIndustrial.tendQuality < tGlitter.tendQuality,
      'Medicine tiers strictly order tend quality: Herbal < Industrial < Glitterworld'
    );
    check(
      Math.abs(tHerbal.tendQuality / tIndustrial.tendQuality - 0.70) < 0.02,
      'Herbal vs Industrial tend ratio matches 0.70x potency'
    );
    check(
      Math.abs(tGlitter.tendQuality / tIndustrial.tendQuality - 1.45) < 0.02,
      'Glitterworld vs Industrial tend ratio matches 1.45x potency'
    );

    // Zero-freebie check on empty medicine stock
    const emptyMeds = createMedicalSupplyPool({ herbal: 0, industrial: 0, glitterworld: 0 });
    const rejectedTend = tendColonistDisease(medCompareA, {
      colonistId: 'c1',
      medicineTier: 'glitterworld',
      doctorSkill: 15,
      medicineStock: emptyMeds,
    });
    check(
      !rejectedTend.ok && !rejectedTend.medicineConsumed && emptyMeds.glitterworld === 0,
      'Zero-freebie: tending with empty medicine stock fails cleanly without negative stock'
    );

    // Exact immunity modifiers verification
    const baseImm = computeImmunityGainFactor({ ageYears: 30 });
    const bedRestImm = computeImmunityGainFactor({ inBedRest: true, ageYears: 30 });
    const hospitalImm = computeImmunityGainFactor({ inHospitalBed: true, ageYears: 30 });
    const vitalsImm = computeImmunityGainFactor({ hasVitalsMonitor: true, ageYears: 30 });
    const cleanImm = computeImmunityGainFactor({ cleanRoom: true, ageYears: 30 });
    const fullHospitalImm = computeImmunityGainFactor({
      inBedRest: true,
      inHospitalBed: true,
      hasVitalsMonitor: true,
      cleanRoom: true,
      ageYears: 30,
    });
    const elderlyImm = computeImmunityGainFactor({ ageYears: 73 });
    const immunizerImm = computeImmunityGainFactor({ immunizerBonus: 0.15, ageYears: 30 });
    check(baseImm === 1.0, 'Baseline adult immunity gain factor is 1.00');
    check(bedRestImm === 1.10, 'Bed Rest alone grants exact +10% immunity speed');
    check(hospitalImm === 1.11, 'Hospital Bed alone grants exact +11% immunity speed');
    check(vitalsImm === 1.07, 'Vitals Monitor alone grants exact +7% immunity speed');
    check(cleanImm === 1.06, 'Clean Room alone grants exact +6% immunity speed');
    check(fullHospitalImm === 1.34, 'Full Hospital Ward (Bed Rest + Hospital Bed + Vitals + Clean) totals +34%');
    check(elderlyImm === 0.80, 'Elderly age 73 applies exact -20% age immunity modifier');
    check(immunizerImm === 1.15, 'Immunizer modifier adjusts immunity speed accurately');

    // =========================================================================
    // 5. Surgery & 6 Bionic Organs: Costs, Cap <= 0.98, Failures, Bounded Stats
    // =========================================================================
    const maxChance = computeSurgerySuccessChance({
      implantId: 'bionic_arm',
      doctorSkill: 20,
      inHospitalBed: true,
      hasVitalsMonitor: true,
      roomCleanliness: 1.0,
      roomLight: 1.0,
      medicineTier: 'glitterworld',
      inspiredSurgery: true,
    });
    check(
      maxChance === SURGERY_MAX_SUCCESS_CHANCE && maxChance <= 0.98,
      'Surgical success chance is strictly capped at <= 0.98 even with max skill, glitterworld & inspiration'
    );

    const dirtyUnskilledChance = computeSurgerySuccessChance({
      implantId: 'archotech_neural_core',
      doctorSkill: 2,
      inHospitalBed: false,
      hasVitalsMonitor: false,
      roomCleanliness: -1.5,
      roomLight: 0.1,
      medicineTier: 'herbal',
    });
    check(
      dirtyUnskilledChance < 0.15 && dirtyUnskilledChance >= 0.05,
      'Unskilled doctor in filthy dark room has severe surgical failure risk (< 15% chance)'
    );

    // Zero-freebie atomic shortfall rejection for each of the 4 cost resources
    const surgState = createRimworldMedicalQualityState(61020, 5, 'Ironvale');
    const missingSteel = createSurgerySupplyPool({ steel: 10, component: 10, medicine: 10, silver: 1000 });
    const missingComp = createSurgerySupplyPool({ steel: 200, component: 1, medicine: 10, silver: 1000 });
    const missingMed = createSurgerySupplyPool({ steel: 200, component: 10, medicine: 0, silver: 1000 });
    const missingSilver = createSurgerySupplyPool({ steel: 200, component: 10, medicine: 10, silver: 50 });

    const r1 = performBionicSurgery(surgState, {
      colonistId: 's-1',
      colonistName: 'Lina Shaw',
      implantId: 'bionic_heart',
      doctorSkill: 16,
      supplies: missingSteel,
      inHospitalBed: true,
    });
    check(
      !r1.ok &&
        r1.outcome === 'rejected_insufficient_resources' &&
        missingSteel.steel === 10 &&
        missingSteel.component === 10 &&
        missingSteel.medicine === 10 &&
        missingSteel.silver === 1000,
      'Shortfall in Steel rejects surgery atomically with zero partial deduction'
    );

    const r2 = performBionicSurgery(surgState, {
      colonistId: 's-1',
      implantId: 'bionic_spine',
      doctorSkill: 16,
      supplies: missingComp,
      inHospitalBed: true,
    });
    check(!r2.ok && missingComp.steel === 200 && missingComp.silver === 1000, 'Shortfall in Components rejects surgery atomically');

    const r3 = performBionicSurgery(surgState, {
      colonistId: 's-1',
      implantId: 'bionic_eyes',
      doctorSkill: 16,
      supplies: missingMed,
      inHospitalBed: true,
    });
    check(!r3.ok && missingMed.steel === 200 && missingMed.component === 10, 'Shortfall in Medicine rejects surgery atomically');

    const r4 = performBionicSurgery(surgState, {
      colonistId: 's-1',
      implantId: 'archotech_neural_core',
      doctorSkill: 16,
      supplies: missingSilver,
      inHospitalBed: true,
    });
    check(!r4.ok && missingSilver.silver === 50 && missingSilver.medicine === 10, 'Shortfall in Silver rejects surgery atomically');

    // Real surgical failure in filthy dark room with unskilled doctor consumes supplies and injures patient
    const failState = createRimworldMedicalQualityState(61025, 5, 'Ironvale');
    const failSupplies = createSurgerySupplyPool({ steel: 2000, component: 100, medicine: 100, silver: 10000 });
    let observedFailure = false;
    let observedInjury = 0;
    let observedRecovery = 0;
    const steelBeforeFail = failSupplies.steel;
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const attemptRes = performBionicSurgery(failState, {
        colonistId: `fail-p-${attempt}`,
        colonistName: `Patient ${attempt + 1}`,
        implantId: 'archotech_neural_core',
        doctorSkill: 1,
        doctorName: 'Novice Med',
        supplies: failSupplies,
        inHospitalBed: false,
        roomCleanliness: -1.5,
        roomLight: 0.0,
        medicineTier: 'herbal',
      });
      if (!attemptRes.ok && attemptRes.outcome !== 'rejected_insufficient_resources') {
        observedFailure = true;
        observedInjury = attemptRes.injuryDamage;
        observedRecovery = attemptRes.recoveryDays;
        check(
          !attemptRes.installed &&
            attemptRes.costPaid.steel === BIONIC_IMPLANT_CATALOG.archotech_neural_core.cost.steel &&
            attemptRes.costPaid.component === BIONIC_IMPLANT_CATALOG.archotech_neural_core.cost.component &&
            attemptRes.costPaid.medicine === BIONIC_IMPLANT_CATALOG.archotech_neural_core.cost.medicine &&
            attemptRes.costPaid.silver === BIONIC_IMPLANT_CATALOG.archotech_neural_core.cost.silver,
          'Failed surgery still consumes full Steel/Component/Medicine/Silver costs (zero freebies)'
        );
        break;
      }
    }
    check(
      observedFailure && observedInjury >= 12 && observedRecovery >= 2 && failSupplies.steel < steelBeforeFail,
      'Unskilled surgery in dirty dark room triggers real failure with injury damage and recovery days'
    );

    // Install all 6 unique bionic organs on a colonist using skilled surgeon in sterile hospital
    const bionicState = createRimworldMedicalQualityState(61030, 8, 'Ironvale');
    const richSupplies = createSurgerySupplyPool({ steel: 3000, component: 150, medicine: 100, silver: 15000 });
    const expectedCosts: Record<BionicImplantId, boolean> = {
      bionic_heart: false,
      bionic_spine: false,
      bionic_eyes: false,
      bionic_arm: false,
      bionic_leg: false,
      archotech_neural_core: false,
    };

    for (const implantId of BIONIC_IMPLANT_IDS) {
      let installed = false;
      for (let retry = 0; retry < 4 && !installed; retry += 1) {
        const beforeSteel = richSupplies.steel;
        const beforeComp = richSupplies.component;
        const beforeMed = richSupplies.medicine;
        const beforeSilver = richSupplies.silver;
        const spec = BIONIC_IMPLANT_CATALOG[implantId];

        const res = performBionicSurgery(bionicState, {
          colonistId: 'ace-1',
          colonistName: 'Elena Vance',
          implantId,
          doctorSkill: 18,
          doctorName: 'Dr. Sera Lin',
          supplies: richSupplies,
          inHospitalBed: true,
          hasVitalsMonitor: true,
          roomCleanliness: 0.8,
          roomLight: 1.0,
          medicineTier: 'glitterworld',
        });

        const exactDeduction =
          beforeSteel - richSupplies.steel === spec.cost.steel &&
          beforeComp - richSupplies.component === spec.cost.component &&
          beforeMed - richSupplies.medicine === spec.cost.medicine &&
          beforeSilver - richSupplies.silver === spec.cost.silver;

        if (res.ok && res.installed && exactDeduction) {
          installed = true;
          expectedCosts[implantId] = true;
        }
      }
      check(expectedCosts[implantId], `Successfully installed ${BIONIC_IMPLANT_CATALOG[implantId].label} with exact real resource cost deducted`);
    }

    // Duplicate implant rejected with zero cost deducted
    const silverBeforeDup = richSupplies.silver;
    const dupImplant = performBionicSurgery(bionicState, {
      colonistId: 'ace-1',
      colonistName: 'Elena Vance',
      implantId: 'bionic_heart',
      doctorSkill: 18,
      supplies: richSupplies,
      inHospitalBed: true,
    });
    check(
      !dupImplant.ok &&
        dupImplant.outcome === 'rejected_already_installed' &&
        richSupplies.silver === silverBeforeDup,
      'Duplicate bionic implant on same slot is rejected without charging resources'
    );

    // Check bounded aggregate bionic bonuses
    const fullBionicBonuses = getColonistBionicBonuses(bionicState, 'ace-1');
    check(
      fullBionicBonuses.moving > 0 && fullBionicBonuses.moving <= BIONIC_STAT_CAPS.moving,
      'Bionic moving bonus is positive and strictly bounded'
    );
    check(
      fullBionicBonuses.manipulation > 0 && fullBionicBonuses.manipulation <= BIONIC_STAT_CAPS.manipulation,
      'Bionic manipulation bonus is positive and strictly bounded'
    );
    check(
      fullBionicBonuses.sight > 0 && fullBionicBonuses.sight <= BIONIC_STAT_CAPS.sight,
      'Bionic sight bonus is positive and strictly bounded'
    );
    check(
      fullBionicBonuses.research > 0 && fullBionicBonuses.research <= BIONIC_STAT_CAPS.research,
      'Bionic research bonus is positive and strictly bounded'
    );
    check(
      fullBionicBonuses.immunity === 0.22 && fullBionicBonuses.immunity <= BIONIC_STAT_CAPS.immunity,
      'Bionic Heart + Archotech Neural Core immunity bonus sums accurately to +22% and stays bounded'
    );

    // Verify installed bionics automatically boost colonist disease immunity gain in stepMedicalQualityDaily
    triggerDiseaseOutbreak(bionicState, {
      colonistId: 'ace-1',
      colonistName: 'Elena Vance',
      diseaseId: 'flu',
      day: 8,
    });
    const bionicFluStep = stepMedicalQualityDaily(bionicState, {
      defaultCare: { inBedRest: false, inHospitalBed: false, hasVitalsMonitor: false, cleanRoom: false },
    });
    const aceProgress = bionicFluStep.progressedCases.find((p) => p.colonistId === 'ace-1');
    check(
      Boolean(aceProgress && aceProgress.immunityGainFactor === 1.22),
      'Installed bionics automatically boost daily disease immunity gain factor (+22%)'
    );

    // =========================================================================
    // 6. 7-Tier Quality Craftsmanship, Stat Multipliers, Inspired Creativity & Engravings
    // =========================================================================
    for (let i = 1; i < QUALITY_TIERS.length; i += 1) {
      const prev = QUALITY_TIER_CATALOG[QUALITY_TIERS[i - 1]];
      const curr = QUALITY_TIER_CATALOG[QUALITY_TIERS[i]];
      check(
        curr.statMultipliers.weaponDps > prev.statMultipliers.weaponDps &&
          curr.statMultipliers.weaponAp > prev.statMultipliers.weaponAp &&
          curr.statMultipliers.armorRating > prev.statMultipliers.armorRating &&
          curr.statMultipliers.bedRest > prev.statMultipliers.bedRest &&
          curr.statMultipliers.sculptureBeauty > prev.statMultipliers.sculptureBeauty &&
          curr.marketValueMultiplier > prev.marketValueMultiplier,
        `Quality tier ${curr.label} strictly improves all stat and value multipliers over ${prev.label}`
      );
    }

    // Verify all 7 quality tiers are deterministically reachable across skill 0..20
    const craftState = createRimworldMedicalQualityState(61040, 12, 'Dawnwatch');
    const seenTiers = new Set<CraftQualityTier>();
    for (let skill = 0; skill <= 20; skill += 2) {
      for (let sample = 0; sample < 25; sample += 1) {
        const res = rollCraftQualityWithEngraving(craftState, {
          itemName: 'Charge Rifle',
          itemCategory: 'weapon',
          crafterSkill: skill,
          crafterName: 'Toby Reed',
          inspiredCreativity: skill === 20 && sample === 0,
          milestone: 'defended the eastern wall',
          commemoratedColonist: 'Elena Vance',
        });
        seenTiers.add(res.quality);
      }
    }
    check(seenTiers.size === 7, 'All 7 quality tiers (Awful through Legendary) are reachable deterministically');

    // Verify higher skill produces higher average quality tier
    const lowSkillState = createRimworldMedicalQualityState(61041, 1);
    const highSkillState = createRimworldMedicalQualityState(61041, 1);
    let lowSum = 0;
    let highSum = 0;
    for (let i = 0; i < 40; i += 1) {
      lowSum += rollCraftQualityWithEngraving(lowSkillState, {
        itemName: 'Steel Longsword',
        itemCategory: 'weapon',
        crafterSkill: 1,
        rollSeedOverride: 7000 + i,
      }).tierIndex;
      highSum += rollCraftQualityWithEngraving(highSkillState, {
        itemName: 'Steel Longsword',
        itemCategory: 'weapon',
        crafterSkill: 19,
        rollSeedOverride: 7000 + i,
      }).tierIndex;
    }
    check(
      highSum / 40 - lowSum / 40 >= 2.5,
      'Skill 19 crafter averages dramatically higher quality tier than skill 1 crafter'
    );

    // Exact Inspired Creativity (+2 tiers, capped at Legendary) comparison on identical roll seed
    const inspTestStateA = createRimworldMedicalQualityState(61045, 15, 'Dawnwatch');
    const inspTestStateB = createRimworldMedicalQualityState(61045, 15, 'Dawnwatch');
    let checkedBoostBelowCap = false;
    let checkedBoostAtCap = false;
    for (let seedOffset = 0; seedOffset < 60; seedOffset += 1) {
      const baseRes = rollCraftQualityWithEngraving(inspTestStateA, {
        itemName: 'Royal Bed',
        itemCategory: 'bed',
        crafterSkill: seedOffset < 30 ? 8 : 20,
        crafterName: 'Marcus Hale',
        inspiredCreativity: false,
        rollSeedOverride: 91000 + seedOffset,
      });
      const inspRes = rollCraftQualityWithEngraving(inspTestStateB, {
        itemName: 'Royal Bed',
        itemCategory: 'bed',
        crafterSkill: seedOffset < 30 ? 8 : 20,
        crafterName: 'Marcus Hale',
        inspiredCreativity: true,
        milestone: 'raised the grand hospital',
        commemoratedColonist: 'Sera Lin',
        rollSeedOverride: 91000 + seedOffset,
      });

      const expectedIndex = Math.min(6, baseRes.baseTierIndex + INSPIRED_CREATIVITY_TIER_BOOST);
      if (baseRes.baseTierIndex <= 4 && !checkedBoostBelowCap) {
        check(
          inspRes.tierIndex === baseRes.baseTierIndex + 2 &&
            inspRes.baseTierIndex === baseRes.baseTierIndex &&
            inspRes.inspirationBoostApplied,
          'Inspired Creativity adds exact +2 quality tiers on identical roll seed'
        );
        checkedBoostBelowCap = true;
      }
      if (baseRes.baseTierIndex >= 5 && !checkedBoostAtCap) {
        check(
          inspRes.tierIndex === 6 && inspRes.quality === 'legendary',
          'Inspired Creativity caps cleanly at Legendary (index 6)'
        );
        checkedBoostAtCap = true;
      }
      if (inspRes.tierIndex !== expectedIndex) {
        check(false, `Inspired Creativity tier mismatch at seed ${seedOffset}`);
      }
    }
    check(checkedBoostBelowCap && checkedBoostAtCap, 'Verified Inspired Creativity both below cap and at Legendary cap');

    // Art Engraving presence & content quality checks
    const artState = createRimworldMedicalQualityState(61050, 22, 'Starfall Bastion');
    let checkedNormalNoArt = false;
    let checkedExcellentArt = false;
    let checkedMasterworkArt = false;
    let checkedLegendaryArt = false;

    for (let s = 0; s < 120; s += 1) {
      const skill = s < 30 ? 5 : s < 60 ? 12 : s < 90 ? 17 : 20;
      const inspired = s >= 90;
      const r = rollCraftQualityWithEngraving(artState, {
        itemName: 'Marble Grand Sculpture',
        itemCategory: 'sculpture',
        crafterSkill: skill,
        crafterName: 'Elena Vance',
        inspiredCreativity: inspired,
        day: 22,
        milestone: 'survived the autumn plague',
        commemoratedColonist: 'Bram Mercer',
        rollSeedOverride: 55000 + s,
      });

      if (r.tierIndex <= 3 && !checkedNormalNoArt) {
        check(r.engraving === null, 'Awful/Poor/Normal/Good items have no art engraving');
        checkedNormalNoArt = true;
      }
      if (r.quality === 'excellent' && !checkedExcellentArt) {
        check(
          r.engraving !== null &&
            r.engraving.description.includes('Starfall Bastion') &&
            r.engraving.description.includes('Day 22') &&
            r.engraving.description.includes('Elena Vance') &&
            !SNAKE_CASE_REGEX.test(r.engraving.title) &&
            !SNAKE_CASE_REGEX.test(r.engraving.description),
          'Excellent item generates plain-English engraving commemorating colony, crafter, and day'
        );
        checkedExcellentArt = true;
      }
      if (r.quality === 'masterwork' && !checkedMasterworkArt) {
        check(
          r.engraving !== null &&
            r.engraving.description.includes('Masterwork') &&
            r.engraving.description.includes('Bram Mercer') &&
            r.engraving.description.includes('survived the autumn plague') &&
            !SNAKE_CASE_REGEX.test(r.engraving.description),
          'Masterwork item generates plain-English engraving commemorating colonist and milestone'
        );
        checkedMasterworkArt = true;
      }
      if (r.quality === 'legendary' && !checkedLegendaryArt) {
        check(
          r.engraving !== null &&
            r.engraving.description.includes('Legendary') &&
            r.engraving.description.includes('Starfall Bastion') &&
            !SNAKE_CASE_REGEX.test(r.engraving.title) &&
            !SNAKE_CASE_REGEX.test(r.engraving.description),
          'Legendary item generates plain-English engraving with zero snake_case'
        );
        checkedLegendaryArt = true;
      }
    }
    check(
      checkedNormalNoArt && checkedExcellentArt && checkedMasterworkArt && checkedLegendaryArt,
      'Verified art engraving rules across Normal/Excellent/Masterwork/Legendary'
    );

    // =========================================================================
    // 7. Mathematical ZERO-ARBITRAGE Market Price Proof Across All 7 Tiers & Categories
    // =========================================================================
    let arbitrageViolations = 0;
    let valuationsChecked = 0;
    const baseValuesToProbe = [1, 10, 50, 160, 320, 720, 2500];

    for (const category of CRAFT_ITEM_CATEGORIES) {
      for (const quality of QUALITY_TIERS) {
        for (const baseValue of baseValuesToProbe) {
          for (const traderSkill of [0, 10, 20]) {
            for (const inspiredTrade of [false, true]) {
              const val = computeQualityMarketValue({
                baseValue,
                quality,
                itemCategory: category,
                traderSkill,
                inspiredTrade,
              });
              valuationsChecked += 1;
              if (
                !(val.buyPrice > val.sellPrice) ||
                val.spreadSilver < 2 ||
                !val.arbitrageFree ||
                !(val.buyFactor > val.sellFactor)
              ) {
                arbitrageViolations += 1;
              }
            }
          }
        }
      }
    }
    check(
      valuationsChecked === 7 * CRAFT_ITEM_CATEGORIES.length * baseValuesToProbe.length * 6 &&
        arbitrageViolations === 0,
      `Mathematical zero-arbitrage proof: buyPrice strictly > sellPrice across all ${valuationsChecked} tier/category/value/skill/inspiration combinations`
    );

    // Verify monotonic market value scaling across all 7 tiers
    const tierMarketValues = QUALITY_TIERS.map(
      (q) => computeQualityMarketValue({ baseValue: 400, quality: q, itemCategory: 'armor' }).marketValue
    );
    let monotonicValues = true;
    for (let i = 1; i < tierMarketValues.length; i += 1) {
      if (!(tierMarketValues[i] > tierMarketValues[i - 1])) monotonicValues = false;
    }
    check(monotonicValues, 'Market values increase strictly monotonically from Awful to Legendary');
    check(
      tierMarketValues[6] === 1600 && tierMarketValues[0] === 200,
      'Awful (0.50x) and Legendary (4.00x) market values match exact multipliers'
    );

    // =========================================================================
    // 8. Compact Save Serialization (< 2.5 KB) Lossless Round-Trip & Determinism
    // =========================================================================
    const richSaveState = createRimworldMedicalQualityState(61099, 14, 'Aurelia Outpost');
    const richMedPool = createMedicalSupplyPool({ herbal: 10, industrial: 10, glitterworld: 10 });
    const richSurgPool = createSurgerySupplyPool({ steel: 5000, component: 200, medicine: 100, silver: 25000 });

    // Populate active diseases across all 5 types
    const allDiseases: DiseaseId[] = ['plague', 'malaria', 'flu', 'gut_worms', 'muscle_parasites'];
    for (let i = 0; i < allDiseases.length; i += 1) {
      triggerDiseaseOutbreak(richSaveState, {
        colonistId: `p-${i + 1}`,
        colonistName: `Colonist ${i + 1}`,
        diseaseId: allDiseases[i],
        day: 14,
        ageYears: 28 + i * 7,
      });
    }
    tendColonistDisease(richSaveState, {
      colonistId: 'p-1',
      medicineTier: 'glitterworld',
      doctorSkill: 16,
      inHospitalBed: true,
      hasVitalsMonitor: true,
      cleanRoom: true,
      medicineStock: richMedPool,
    });
    tendColonistDisease(richSaveState, {
      colonistId: 'p-2',
      medicineTier: 'industrial',
      doctorSkill: 11,
      inHospitalBed: true,
      medicineStock: richMedPool,
    });
    stepMedicalQualityDaily(richSaveState, {
      careByColonist: {
        'p-1': { inBedRest: true, inHospitalBed: true, hasVitalsMonitor: true, cleanRoom: true },
        'p-2': { inBedRest: true, inHospitalBed: true },
      },
    });

    // Install bionics on multiple colonists
    for (let c = 1; c <= 4; c += 1) {
      performBionicSurgery(richSaveState, {
        colonistId: `b-${c}`,
        colonistName: `Augment ${c}`,
        implantId: BIONIC_IMPLANT_IDS[c - 1],
        doctorSkill: 19,
        supplies: richSurgPool,
        inHospitalBed: true,
        hasVitalsMonitor: true,
        roomCleanliness: 0.9,
        roomLight: 1.0,
        medicineTier: 'glitterworld',
      });
    }

    // Craft 6 engraved Masterwork/Legendary works
    for (let w = 0; w < 6; w += 1) {
      rollCraftQualityWithEngraving(richSaveState, {
        itemName: w % 2 === 0 ? 'Master Rifle' : 'Royal Marble Statue',
        itemCategory: w % 2 === 0 ? 'weapon' : 'sculpture',
        crafterSkill: 20,
        crafterName: 'Elena Vance',
        inspiredCreativity: true,
        milestone: `defended outpost wave ${w + 1}`,
        commemoratedColonist: `Hero ${w + 1}`,
      });
    }

    const serialized = serializeMedicalQualityForSave(richSaveState);
    const byteSize = utf8Bytes(serialized);
    check(
      byteSize < MEDICAL_QUALITY_MAX_SAVE_BYTES && byteSize === getMedicalQualitySaveBytes(richSaveState),
      `Rich populated colony save is strictly < 2.5 KB (${byteSize} bytes < ${MEDICAL_QUALITY_MAX_SAVE_BYTES} bytes)`
    );

    const restored = deserializeMedicalQualityFromSave(serialized);
    const reserialized = serializeMedicalQualityForSave(restored);
    check(
      reserialized === serialized,
      'Save serialization -> deserialization -> reserialization is 100% byte-identical and lossless'
    );
    check(
      restored.seed === richSaveState.seed &&
        restored.day === richSaveState.day &&
        restored.colonyName === richSaveState.colonyName &&
        restored.actionSeq === richSaveState.actionSeq &&
        restored.activeCases.length === richSaveState.activeCases.length &&
        restored.bionicLoadouts.length === richSaveState.bionicLoadouts.length &&
        restored.artWorks.length === richSaveState.artWorks.length &&
        JSON.stringify(restored.stats) === JSON.stringify(richSaveState.stats),
      'Deserialized state preserves all core fields, active diseases, bionics, artworks, and stats losslessly'
    );
    check(
      JSON.stringify(restored.artWorks) === JSON.stringify(richSaveState.artWorks),
      'Deserialized art engravings reconstruct 100% identical titles and descriptions losslessly'
    );

    // Deterministic continuation after deserialize matches original state exactly
    const origNextStep = stepMedicalQualityDaily(richSaveState, {
      defaultCare: { inBedRest: true, inHospitalBed: true },
    });
    const restNextStep = stepMedicalQualityDaily(restored, {
      defaultCare: { inBedRest: true, inHospitalBed: true },
    });
    check(
      JSON.stringify(origNextStep) === JSON.stringify(restNextStep) &&
        serializeMedicalQualityForSave(richSaveState) === serializeMedicalQualityForSave(restored),
      'Post-load simulation continuation is 100% deterministic and identical to live state'
    );

    // Stress-capped worst-case colony save stays strictly under 2.5 KB
    const stressState = createRimworldMedicalQualityState(61999, 88, 'Grand Citadel Horizon');
    const stressSurg = createSurgerySupplyPool({ steel: 99999, component: 9999, medicine: 9999, silver: 999999 });
    for (let i = 0; i < 15; i += 1) {
      triggerDiseaseOutbreak(stressState, {
        colonistId: `stress-p-${i}`,
        colonistName: `Long Colonist Name ${i}`,
        diseaseId: allDiseases[i % allDiseases.length],
        day: 88,
      });
    }
    for (let i = 0; i < 16; i += 1) {
      for (const imp of BIONIC_IMPLANT_IDS) {
        performBionicSurgery(stressState, {
          colonistId: `bionic-p-${i}`,
          colonistName: `Augmented Hero ${i}`,
          implantId: imp,
          doctorSkill: 20,
          supplies: stressSurg,
          inHospitalBed: true,
          hasVitalsMonitor: true,
          roomCleanliness: 1.0,
          roomLight: 1.0,
          medicineTier: 'glitterworld',
        });
      }
    }
    for (let i = 0; i < 10; i += 1) {
      rollCraftQualityWithEngraving(stressState, {
        itemName: 'Legendary Plasma Rifle',
        itemCategory: 'weapon',
        crafterSkill: 20,
        crafterName: 'Master Artisan Vance',
        inspiredCreativity: true,
        milestone: 'endured the great starfall siege and built the medical bay',
        commemoratedColonist: 'Commander Sterling',
      });
    }
    const stressSave = serializeMedicalQualityForSave(stressState);
    const stressBytes = utf8Bytes(stressSave);
    check(
      stressBytes < MEDICAL_QUALITY_MAX_SAVE_BYTES,
      `Worst-case stress colony save stays strictly < 2.5 KB (${stressBytes} bytes)`
    );

    // Malformed JSON recovery does not throw
    const recoveredCorrupt = deserializeMedicalQualityFromSave('{invalid json');
    check(
      recoveredCorrupt.day === 1 && recoveredCorrupt.activeCases.length === 0,
      'Corrupt save JSON recovers safely to clean default state'
    );

    // =========================================================================
    // 9. Plain-English UI Hygiene (ZERO Raw snake_case) & Digest Verification
    // =========================================================================
    const digest = getMedicalQualityDigest(richSaveState);
    check(
      digest.activePatients.length === richSaveState.activeCases.length &&
        digest.bionicColonistCount === richSaveState.bionicLoadouts.length &&
        digest.notableArtworksCount === richSaveState.artWorks.length &&
        digest.featuredArtworkLabel !== null &&
        digest.compactSaveBytes < MEDICAL_QUALITY_MAX_SAVE_BYTES,
      'Telemetry digest accurately summarizes active patients, bionics, artworks, and save size'
    );

    // Also test deliberate snake_case inputs to ensure sanitizer strips them from UI strings!
    const sanitizeState = createRimworldMedicalQualityState(61088, 7, 'iron_ridge_base');
    const outSan = triggerDiseaseOutbreak(sanitizeState, {
      colonistId: 'col_raw_1',
      colonistName: 'dr_elena_vance',
      diseaseId: 'muscle_parasites',
      day: 7,
    });
    const craftSan = rollCraftQualityWithEngraving(sanitizeState, {
      itemName: 'charge_rifle_mk2',
      itemCategory: 'weapon',
      crafterSkill: 20,
      crafterName: 'master_toby_reed',
      inspiredCreativity: true,
      milestone: 'repelled_mechanoid_raid',
      commemoratedColonist: 'captain_bram_mercer',
    });
    const sanDigest = getMedicalQualityDigest(sanitizeState);

    const uiStringsToScan: string[] = [
      ...DISEASE_IDS.flatMap((id) => [DISEASE_CATALOG[id].label, DISEASE_CATALOG[id].description]),
      ...MEDICINE_TIERS.flatMap((id) => [MEDICINE_CATALOG[id].label, MEDICINE_CATALOG[id].description]),
      ...BIONIC_IMPLANT_IDS.flatMap((id) => [
        BIONIC_IMPLANT_CATALOG[id].label,
        BIONIC_IMPLANT_CATALOG[id].bodySlotLabel,
        BIONIC_IMPLANT_CATALOG[id].description,
      ]),
      ...QUALITY_TIERS.map((q) => QUALITY_TIER_CATALOG[q].label),
      digest.headline,
      digest.medicalSummary,
      digest.surgerySummary,
      digest.craftSummary,
      digest.featuredArtworkLabel ?? '',
      ...digest.recentHighlights,
      ...digest.activePatients.flatMap((p) => [p.colonistName, p.diseaseLabel, p.statusLabel]),
      outSan.summary,
      craftSan.summary,
      craftSan.engraving?.title ?? '',
      craftSan.engraving?.description ?? '',
      sanDigest.headline,
      sanDigest.medicalSummary,
      sanDigest.surgerySummary,
      sanDigest.craftSummary,
      sanDigest.featuredArtworkLabel ?? '',
      ...sanDigest.recentHighlights,
      ...sanDigest.activePatients.flatMap((p) => [p.colonistName, p.diseaseLabel, p.statusLabel]),
    ];

    const leakedSnakeCase = uiStringsToScan.filter((str) => SNAKE_CASE_REGEX.test(str));
    check(
      leakedSnakeCase.length === 0,
      `Zero raw snake_case leaks across ${uiStringsToScan.length} user-facing UI strings${
        leakedSnakeCase.length > 0 ? ` (found: ${leakedSnakeCase.slice(0, 3).join(' | ')})` : ''
      }`
    );

    // =========================================================================
    // 10. Multi-Disease Priority Tending, Fatal Cleanup & Seed Determinism
    // =========================================================================
    const multiDisState = createRimworldMedicalQualityState(61077, 1, 'Redrock');
    triggerDiseaseOutbreak(multiDisState, {
      colonistId: 'dual-1',
      colonistName: 'Vance Cole',
      diseaseId: 'gut_worms',
      day: 1,
    });
    triggerDiseaseOutbreak(multiDisState, {
      colonistId: 'dual-1',
      colonistName: 'Vance Cole',
      diseaseId: 'plague',
      day: 1,
    });
    check(multiDisState.activeCases.length === 2, 'Colonist can suffer concurrent non-lethal and lethal diseases');
    const autoTend = tendColonistDisease(multiDisState, {
      colonistId: 'dual-1',
      medicineTier: 'herbal',
      doctorSkill: 4,
    });
    check(
      autoTend.ok && autoTend.diseaseId === 'plague',
      'Auto-tending without diseaseId prioritizes lethal Plague ahead of non-lethal Gut Worms'
    );
    // Leave untreated thereafter -> Plague kills and cleans up both active cases
    const dualFatalStep = stepMedicalQualityDaily(multiDisState, { days: 5 });
    check(
      dualFatalStep.fatalColonistIds.includes('dual-1') && multiDisState.activeCases.length === 0,
      'Fatal Plague outcome cleans up all remaining active diseases for the deceased colonist'
    );

    const runFullScenario = (seed: number): string => {
      const s = createRimworldMedicalQualityState(seed, 1, 'Vanguard Hold');
      const mPool = createMedicalSupplyPool({ herbal: 4, industrial: 6, glitterworld: 4 });
      const sPool = createSurgerySupplyPool({ steel: 1200, component: 60, medicine: 30, silver: 5000 });
      triggerDiseaseOutbreak(s, { colonistId: 'c-a', colonistName: 'Elena Vance', diseaseId: 'plague' });
      tendColonistDisease(s, {
        colonistId: 'c-a',
        medicineTier: 'industrial',
        doctorSkill: 13,
        inHospitalBed: true,
        hasVitalsMonitor: true,
        cleanRoom: true,
        medicineStock: mPool,
      });
      stepMedicalQualityDaily(s, {
        defaultCare: { inBedRest: true, inHospitalBed: true, hasVitalsMonitor: true, cleanRoom: true },
      });
      performBionicSurgery(s, {
        colonistId: 'c-b',
        colonistName: 'Marcus Hale',
        implantId: 'bionic_heart',
        doctorSkill: 14,
        supplies: sPool,
        inHospitalBed: true,
        roomCleanliness: 0.5,
        roomLight: 1.0,
      });
      rollCraftQualityWithEngraving(s, {
        itemName: 'Assault Rifle',
        itemCategory: 'weapon',
        crafterSkill: 16,
        crafterName: 'Sera Lin',
        inspiredCreativity: true,
        milestone: 'held the northern gate',
        commemoratedColonist: 'Marcus Hale',
      });
      return serializeMedicalQualityForSave(s);
    };

    const detRunA = runFullScenario(612345);
    const detRunB = runFullScenario(612345);
    const detRunC = runFullScenario(612346);
    check(detRunA === detRunB, 'Identical seed produces 100% byte-identical end-to-end medical/surgery/craft state');
    check(detRunA !== detRunC, 'Different seeds diverge deterministically');

    // =========================================================================
    // 11. Static Source Hygiene Scan: 0 Non-Seeded RNG, 0 React/Bridge Imports
    // =========================================================================
    const srcPath = path.resolve(process.cwd(), 'src/game/systems/rimworldMedicalQuality.ts');
    const srcText = fs.readFileSync(srcPath, 'utf8');
    const forbiddenRng = ['Math', '.random'].join('');
    const forbiddenBridge = ['liveRuntime', 'Bridge'].join('');
    const forbiddenReact = ["from 'react'", 'from "react"', '../components', './components'];

    check(!srcText.includes(forbiddenRng), 'Source contains ZERO Math.random() calls');
    check(!srcText.includes(forbiddenBridge), 'Source contains ZERO runtime-bridge imports or references');
    check(
      forbiddenReact.every((pat) => !srcText.includes(pat)),
      'Source contains ZERO React or UI component imports'
    );
  } finally {
    Math.random = originalRandom;
  }

  const passed = failures.length === 0;
  const summary = passed
    ? `PASS: Wave 61 Track 1 RimWorld Medical Disease/Immunity, Bionic Surgery & 7-Tier Quality Core (${assertions} assertions passed)`
    : `FAIL: Wave 61 Track 1 (${failures.length} failed out of ${assertions}):\n${failures.join('\n')}`;

  return { passed, assertions, summary };
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1] && process.argv[1].includes('wave61RimworldMedQual'));

if (isDirectRun) {
  const res = runWave61RimworldMedQualTests();
  console.log(res.summary);
  if (!res.passed) {
    process.exit(1);
  }
}
