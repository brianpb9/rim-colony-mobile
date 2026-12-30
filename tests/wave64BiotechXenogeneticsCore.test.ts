import fs from 'node:fs';
import path from 'node:path';
import {
  ATOMIZER_POWER_W,
  ATOMIZER_WORK_PER_PACK,
  BANDWIDTH_PER_BAND_NODE,
  BANDWIDTH_PER_MECHLINK_TIER,
  BIOTECH_GENE_CATALOG,
  BIOTECH_GENE_IDS,
  BIOTECH_TRADE_CATALOG,
  BIOTECH_TRADE_ITEM_IDS,
  BIOTECH_XENOGENETICS_MAX_SAVE_BYTES,
  COMBAT_MECH_CATALOG,
  COMBAT_MECH_STATUSES,
  COMBAT_MECH_STATUS_LABELS,
  COMBAT_MECH_TYPE_IDS,
  GENES_REGROWING_DAYS,
  GENE_EXTRACTOR_POWER_W,
  MAX_BIOTECH_COLONISTS,
  MAX_COLONIST_ID_LEN,
  MAX_COMBAT_MECHS,
  MAX_GENEPACKS,
  MAX_XENOGERMS,
  MECHANITOR_BASE_BANDWIDTH,
  NEGATIVE_GENE_IDS,
  POSITIVE_GENE_IDS,
  SUBCORE_TIER_CATALOG,
  SUBCORE_TIER_IDS,
  XENOGERM_COMA_DAYS,
  assembleXenogerm,
  assignMechanitor,
  atomizeWastepacks,
  bagPollutedTerrain,
  computeBiotechMarketQuote,
  computeMechanitorBandwidth,
  computeMetabolicHungerRate,
  computePollutionEffects,
  configureWastepackFreezer,
  craftMechSubcore,
  createBiotechXenogeneticsState,
  decodeGenesBitmask,
  deserializeBiotechXenogeneticsFromSave,
  encodeGenesBitmask,
  evaluateColonistGeneModifiers,
  evaluateGeneSetProfile,
  extractColonistGene,
  gestateCombatMech,
  getBiotechXenogeneticsDigest,
  getBiotechXenogeneticsSaveBytes,
  implantXenogerm,
  inheritChildGenes,
  installBandNode,
  purchaseGenepack,
  rechargeCombatMech,
  registerBiotechColonist,
  sanitizePlainEnglishLabel,
  serializeBiotechXenogeneticsForSave,
  stepBiotechXenogeneticsDaily,
  triggerFireSpewAbility,
  upgradeMechlinkTier,
  type BiotechGeneId,
  type CombatMechTypeId,
} from '../src/game/systems/rimworldBiotechXenogenetics';

const SNAKE_CASE_REGEX = /\b[a-z][a-z0-9]*_[a-z0-9_]+\b/;

function utf8Bytes(str: string): number {
  return new TextEncoder().encode(str).length;
}

export function runWave64BiotechXenogeneticsCoreTests(): {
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
    throw new Error('Non-seeded RNG call detected during Wave 64 Biotech Xenogenetics Core tests!');
  };

  let richSaveBytes = 0;
  let maxCapSaveBytes = 0;

  try {
    // =========================================================================
    // 1. All 12 Authentic Heritable Genes & Bitmask Integrity
    // =========================================================================
    check(BIOTECH_GENE_IDS.length === 12, 'Exactly 12 RimWorld Biotech genes defined');
    check(
      BIOTECH_GENE_IDS.join(',') ===
        'robust,very_fast_runner,super_immune,great_shooting,psychic_hypersensitive,fire_spew,cold_super_tolerance,heat_super_tolerance,darkvision,slow_study,sleepy,delicate',
      'Exact 12 Biotech gene IDs match specification'
    );
    check(POSITIVE_GENE_IDS.length === 9, 'Exactly 9 positive genes defined');
    check(NEGATIVE_GENE_IDS.length === 3, 'Exactly 3 negative tradeoff genes defined');

    check(
      POSITIVE_GENE_IDS.every(
        (id) =>
          BIOTECH_GENE_CATALOG[id].polarity === 'positive' &&
          BIOTECH_GENE_CATALOG[id].metabolism >= -3 &&
          BIOTECH_GENE_CATALOG[id].metabolism <= -1 &&
          BIOTECH_GENE_CATALOG[id].heritable
      ),
      'All 9 positive genes are heritable and cost metabolism in [-3, -1]'
    );
    check(
      NEGATIVE_GENE_IDS.every(
        (id) =>
          BIOTECH_GENE_CATALOG[id].polarity === 'negative' &&
          BIOTECH_GENE_CATALOG[id].metabolism >= 1 &&
          BIOTECH_GENE_CATALOG[id].metabolism <= 2 &&
          BIOTECH_GENE_CATALOG[id].heritable
      ),
      'All 3 negative tradeoff genes are heritable and grant metabolism in [+1, +2]'
    );

    // Individual stat effects for all 12 genes
    check(evaluateGeneSetProfile(['robust']).incomingDamageMultiplier === 0.75, 'robust reduces incoming damage by 25% (0.75x)');
    check(evaluateGeneSetProfile(['very_fast_runner']).moveSpeedDelta === 0.4, 'very_fast_runner grants +0.4 move speed');
    check(evaluateGeneSetProfile(['super_immune']).immunityGainMultiplier === 1.3, 'super_immune grants +30% immunity gain (1.30x)');
    check(evaluateGeneSetProfile(['great_shooting']).shootingSkillBonus === 4, 'great_shooting grants +4 Shooting skill');
    const psyProfile = evaluateGeneSetProfile(['psychic_hypersensitive']);
    check(
      psyProfile.psychicSensitivityMultiplier === 1.4 &&
        psyProfile.psyfocusGainMultiplier === 1.4 &&
        psyProfile.neuralHeatCapacityMultiplier === 1.4,
      'psychic_hypersensitive grants +40% psyfocus gain and neural heat capacity (1.40x)'
    );
    check(evaluateGeneSetProfile(['fire_spew']).hasFireSpew === true, 'fire_spew unlocks short-range flame cone');
    check(evaluateGeneSetProfile(['cold_super_tolerance']).minSafeTempDeltaC === -15, 'cold_super_tolerance lowers min safe temp by -15 C');
    check(evaluateGeneSetProfile(['heat_super_tolerance']).maxSafeTempDeltaC === 15, 'heat_super_tolerance raises max safe temp by +15 C');
    const darkProfile = evaluateGeneSetProfile(['darkvision']);
    check(
      darkProfile.negatesDarknessPenalty === true && darkProfile.darknessPenaltyMultiplier === 0,
      'darkvision removes all darkness penalties'
    );
    check(evaluateGeneSetProfile(['slow_study']).researchXpMultiplier === 0.75, 'slow_study reduces research/XP by 25% (0.75x)');
    check(evaluateGeneSetProfile(['sleepy']).restDrainMultiplier === 1.2, 'sleepy increases rest drain by 20% (1.20x)');
    check(evaluateGeneSetProfile(['delicate']).incomingDamageMultiplier === 1.15, 'delicate increases damage taken by 15% (1.15x)');

    const allMask = encodeGenesBitmask(BIOTECH_GENE_IDS);
    check(allMask === 4095, 'All 12 genes pack losslessly into 12-bit mask 0xFFF (4095)');
    check(
      decodeGenesBitmask(allMask).join(',') === BIOTECH_GENE_IDS.join(','),
      'Bitmask decode restores exact 12 canonical gene IDs'
    );

    // =========================================================================
    // 2. Exact RimWorld Metabolic Efficiency Curve (-5..+5) & Clamping
    // =========================================================================
    const expectedCurve: ReadonlyArray<[number, number]> = [
      [-5, 2.25],
      [-4, 2.0],
      [-3, 1.75],
      [-2, 1.5],
      [-1, 1.25],
      [0, 1.0],
      [1, 0.9],
      [2, 0.8],
      [3, 0.7],
      [4, 0.6],
      [5, 0.5],
    ];
    for (const [met, expectedRate] of expectedCurve) {
      check(
        computeMetabolicHungerRate(met) === expectedRate,
        `Metabolic efficiency ${met > 0 ? `+${met}` : met} yields exact ${expectedRate}x food consumption`
      );
    }
    check(computeMetabolicHungerRate(-9) === 2.25, 'Metabolic hunger curve clamps below -5 to 2.25x');
    check(computeMetabolicHungerRate(8) === 0.5, 'Metabolic hunger curve clamps above +5 to 0.50x');

    const floorProfile = evaluateGeneSetProfile(['very_fast_runner', 'robust']); // -3 + -2 = -5
    check(
      floorProfile.rawMetabolism === -5 &&
        floorProfile.effectiveMetabolism === -5 &&
        floorProfile.validForAssembly === true &&
        floorProfile.hungerRateMultiplier === 2.25,
      'Net -5 metabolism profile is valid for assembly at exact 2.25x hunger'
    );

    const invalidProfile = evaluateGeneSetProfile(['very_fast_runner', 'robust', 'darkvision']); // -6
    check(
      invalidProfile.rawMetabolism === -6 &&
        invalidProfile.effectiveMetabolism === -5 &&
        invalidProfile.validForAssembly === false,
      'Net -6 metabolism profile is clamped to -5 and rejected for xenogerm assembly'
    );

    const efficientProfile = evaluateGeneSetProfile(['slow_study', 'sleepy', 'delicate']); // +5
    check(
      efficientProfile.rawMetabolism === 5 &&
        efficientProfile.effectiveMetabolism === 5 &&
        efficientProfile.validForAssembly === true &&
        efficientProfile.hungerRateMultiplier === 0.5,
      'All 3 negative tradeoff genes reach +5 metabolism and exact 0.50x hunger'
    );

    // =========================================================================
    // 3. Gene Extractor: Power Gate, 4-Day Regrowth & Lethal Double Extraction
    // =========================================================================
    const donorId = 'col_1767054829104_donor01ab'; // 27 chars (real uid('col') style)
    const baselinerId = 'col_1767054829104_base002cd'; // 27 chars
    const recipientId = 'col_1767054829104_recip03ef'; // 27 chars
    const mechMasterId = 'col_1767054829104_mech004gh'; // 27 chars
    const doomMechId = 'col_1767054829104_fatal05ij'; // 27 chars
    const exact32CharId = 'col_1767054829104_max32charid999'; // exact 32 chars
    check(exact32CharId.length === MAX_COLONIST_ID_LEN, 'Test colonist ID is exact 32 chars');

    let state = createBiotechXenogeneticsState({
      seed: 64001,
      day: 1,
      stockpile: {
        steel: 2500,
        components: 80,
        medicine: 12,
        silver: 4000,
        mechlinks: 2,
        basicSubcores: 2,
        standardSubcores: 2,
        highSubcores: 1,
      },
    });

    state = registerBiotechColonist(state, {
      id: donorId,
      name: 'Kira Solis',
      xenotypeName: 'Hussar Vanguard',
      endogenes: ['robust', 'very_fast_runner', 'super_immune', 'fire_spew', 'darkvision'],
    }).state;
    state = registerBiotechColonist(state, {
      id: baselinerId,
      name: 'Tomas Reed',
      xenotypeName: 'Baseliner',
      endogenes: [],
    }).state;
    state = registerBiotechColonist(state, {
      id: recipientId,
      name: 'Elena Vance',
      xenotypeName: 'Baseliner',
      endogenes: [],
    }).state;

    // Immutability check snapshot
    const beforeUnpowered = serializeBiotechXenogeneticsForSave(state);

    // Unpowered extractor rejected
    const unpoweredExt = extractColonistGene(state, {
      colonistId: donorId,
      targetGeneId: 'robust',
      extractorPowered: false,
      availablePowerW: 0,
    });
    check(!unpoweredExt.result.ok && unpoweredExt.result.genepack === null, 'Unpowered Gene Extractor is rejected');
    check(
      serializeBiotechXenogeneticsForSave(unpoweredExt.state) === beforeUnpowered,
      'Rejected unpowered extraction leaves state 100% immutable'
    );

    // Underpowered extractor (< 400W) rejected
    const lowPowerExt = extractColonistGene(state, {
      colonistId: donorId,
      targetGeneId: 'robust',
      extractorPowered: true,
      availablePowerW: GENE_EXTRACTOR_POWER_W - 50,
    });
    check(!lowPowerExt.result.ok, 'Underpowered Gene Extractor (< 400 W) is rejected');

    // Baseliner with zero genes rejected (zero freebies)
    const baselinerExt = extractColonistGene(state, {
      colonistId: baselinerId,
      extractorPowered: true,
      availablePowerW: 600,
    });
    check(!baselinerExt.result.ok, 'Extracting from a Baseliner with no specialized genes is rejected (zero freebies)');

    // Powered first extraction succeeds and attaches 4-day Genes Regrowing
    const ext1 = extractColonistGene(state, {
      colonistId: donorId,
      targetGeneId: 'robust',
      extractorPowered: true,
      availablePowerW: 500,
    });
    state = ext1.state;
    check(
      ext1.result.ok &&
        !ext1.result.lethal &&
        !ext1.result.colonistDied &&
        ext1.result.genesRegrowingDays === GENES_REGROWING_DAYS &&
        ext1.result.genepack !== null &&
        ext1.result.extractedGeneIds[0] === 'robust' &&
        state.genepacks.length === 1,
      'First powered extraction yields Robust genepack and attaches 4-day Genes Regrowing hediff'
    );
    const gpRobustId = ext1.result.genepack!.id;

    // Wait 3 days -> still 1 day regrowing (not yet safe!)
    const step3 = stepBiotechXenogeneticsDaily(state, { days: 3 });
    state = step3.state;
    const donorDay4 = state.colonists.find((c) => c.id === donorId)!;
    check(donorDay4.genesRegrowingDays === 1 && donorDay4.alive, 'After 3 days, Genes Regrowing has 1 day left');

    // Wait 1 more day (4 total) -> regrowth completes, safe to extract again!
    const step4 = stepBiotechXenogeneticsDaily(state, { days: 1 });
    state = step4.state;
    check(
      step4.result.regrowthCompletedIds.includes(donorId) &&
        state.colonists.find((c) => c.id === donorId)!.genesRegrowingDays === 0,
      'After 4 full days, Genes Regrowing completes safely'
    );

    // Safe second extraction after 4-day cooldown
    const ext2 = extractColonistGene(state, {
      colonistId: donorId,
      targetGeneId: 'very_fast_runner',
      extractorPowered: true,
      availablePowerW: 500,
    });
    state = ext2.state;
    check(
      ext2.result.ok &&
        !ext2.result.lethal &&
        ext2.result.genepack !== null &&
        ext2.result.extractedGeneIds[0] === 'very_fast_runner' &&
        state.colonists.find((c) => c.id === donorId)!.genesRegrowingDays === 4,
      'Extraction after full 4-day regrowth is safe and yields Very Fast Runner genepack'
    );
    const gpFastId = ext2.result.genepack!.id;

    // Wait 4 days again and extract fire_spew safely
    state = stepBiotechXenogeneticsDaily(state, { days: 4 }).state;
    const ext3 = extractColonistGene(state, {
      colonistId: donorId,
      targetGeneId: 'fire_spew',
      extractorPowered: true,
      availablePowerW: 500,
    });
    state = ext3.state;
    const gpFireId = ext3.result.genepack!.id;
    check(ext3.result.ok && !ext3.result.lethal, 'Third safe extraction yields Fire Spew genepack');

    // NOW test LETHAL DOUBLE EXTRACTION on a Mechanitor while genesRegrowingDays > 0!
    state = registerBiotechColonist(state, {
      id: doomMechId,
      name: 'Vance Calder',
      xenotypeName: 'Neanderthal Guard',
      endogenes: ['robust', 'darkvision'],
    }).state;
    const doomAssign = assignMechanitor(state, { colonistId: doomMechId });
    state = doomAssign.state;
    const doomMechGest = gestateCombatMech(state, {
      mechanitorId: doomMechId,
      mechType: 'militor',
      mechName: 'Sentry Alpha',
      gestatorPowered: true,
    });
    state = doomMechGest.state;
    check(doomMechGest.result.ok && doomMechGest.result.mech !== null, 'Doomed Mechanitor gestates a linked Militor');

    // First extraction on Vance -> alive with 4 days regrowing
    const vanceExt1 = extractColonistGene(state, {
      colonistId: doomMechId,
      targetGeneId: 'darkvision',
      extractorPowered: true,
    });
    state = vanceExt1.state;
    const gpDarkId = vanceExt1.result.genepack!.id;
    check(
      vanceExt1.result.ok && !vanceExt1.result.lethal && state.colonists.find((c) => c.id === doomMechId)!.alive,
      'First extraction on Vance leaves him alive with Genes Regrowing (4 days)'
    );

    // Advance only 1 day (3 days still remaining) and EXTRACT AGAIN -> MUST BE LETHAL!
    state = stepBiotechXenogeneticsDaily(state, { days: 1 }).state;
    const vanceExtFatal = extractColonistGene(state, {
      colonistId: doomMechId,
      targetGeneId: 'robust',
      extractorPowered: true,
    });
    state = vanceExtFatal.state;
    const vanceAfter = state.colonists.find((c) => c.id === doomMechId)!;
    const sentryAfter = state.mechs.find((m) => m.id === doomMechGest.result.mech!.id)!;
    check(
      vanceExtFatal.result.ok &&
        vanceExtFatal.result.lethal &&
        vanceExtFatal.result.colonistDied &&
        !vanceAfter.alive &&
        vanceAfter.causeOfDeath !== null &&
        state.stats.totalExtractionFatalities === 1,
      'Double extraction while genesRegrowingDays > 0 is genuinely LETHAL (authentic RimWorld consequence)'
    );
    check(
      vanceExtFatal.result.unlinkedMechIds.includes(sentryAfter.id) && sentryAfter.status === 'unlinked',
      'Fatal extraction of a Mechanitor severs Mechlink and unlinks their combat mechs'
    );

    // Attempting extraction on deceased colonist rejected
    const deadExt = extractColonistGene(state, {
      colonistId: doomMechId,
      extractorPowered: true,
    });
    check(!deadExt.result.ok, 'Cannot extract genes from a deceased colonist');

    // =========================================================================
    // 4. Genepack Purchase, Xenogerm Assembly & 2-Day Implantation Coma
    // =========================================================================
    // Purchase negative tradeoff genepacks with real silver (zero freebies)
    const silverBefore = state.stockpile.silver;
    const buySlow = purchaseGenepack(state, { geneIds: ['slow_study'], socialSkill: 8 });
    state = buySlow.state;
    const buySleepy = purchaseGenepack(state, { geneIds: ['sleepy'], socialSkill: 8 });
    state = buySleepy.state;
    const buyDelicate = purchaseGenepack(state, { geneIds: ['delicate'], socialSkill: 8 });
    state = buyDelicate.state;
    const buyColdHeat = purchaseGenepack(state, {
      geneIds: ['cold_super_tolerance', 'heat_super_tolerance'],
      socialSkill: 8,
    });
    state = buyColdHeat.state;

    check(
      buySlow.result.ok &&
        buySleepy.result.ok &&
        buyDelicate.result.ok &&
        buyColdHeat.result.ok &&
        state.stockpile.silver < silverBefore,
      'Purchased tradeoff and climate tolerance genepacks using real colony silver'
    );

    const gpSlowId = buySlow.result.genepack!.id;
    const gpSleepyId = buySleepy.result.genepack!.id;
    const gpDelicateId = buyDelicate.result.genepack!.id;

    // Reject Xenogerm assembly below -5 metabolism: robust (-2) + very_fast_runner (-3) + fire_spew (-2) = -7!
    const steelBeforeFail = state.stockpile.steel;
    const tooHeavyMet = assembleXenogerm(state, {
      name: 'Overclocked Apex',
      genepackIds: [gpRobustId, gpFastId, gpFireId],
      assemblerPowered: true,
      geneProcessors: 2,
      workPointsProvided: 1200,
    });
    check(
      !tooHeavyMet.result.ok &&
        tooHeavyMet.result.rawMetabolism === -7 &&
        tooHeavyMet.state.stockpile.steel === steelBeforeFail,
      'Xenogerm assembly strictly REJECTS net metabolism -7 (< -5 floor) with zero material loss'
    );

    // Reject -6 metabolism too: robust (-2) + very_fast_runner (-3) + darkvision (-1) = -6!
    const minusSixFail = assembleXenogerm(state, {
      name: 'Night Sprinter',
      genepackIds: [gpRobustId, gpFastId, gpDarkId],
      assemblerPowered: true,
      geneProcessors: 2,
      workPointsProvided: 1200,
    });
    check(
      !minusSixFail.result.ok && minusSixFail.result.rawMetabolism === -6,
      'Xenogerm assembly strictly REJECTS net metabolism -6 (< -5 floor)'
    );

    // Reject unpowered assembler
    const unpoweredAsm = assembleXenogerm(state, {
      name: 'Unpowered Test',
      genepackIds: [gpRobustId, gpFastId],
      assemblerPowered: false,
      workPointsProvided: 1200,
    });
    check(!unpoweredAsm.result.ok, 'Gene Assembler rejects unpowered assembly');

    // Reject insufficient work points
    const lowWorkAsm = assembleXenogerm(state, {
      name: 'Rushed Test',
      genepackIds: [gpRobustId, gpFastId],
      assemblerPowered: true,
      workPointsProvided: 10,
    });
    check(!lowWorkAsm.result.ok, 'Gene Assembler rejects insufficient work points (zero freebies)');

    // Reject complexity exceeding base 6 without Gene Processors (robust 2 + fast 2 + fire 3 + slow 1 + sleepy 1 = 9 > 6)
    const overComplexity = assembleXenogerm(state, {
      name: 'Pyro Vanguard',
      genepackIds: [gpRobustId, gpFastId, gpFireId, gpSlowId, gpSleepyId],
      assemblerPowered: true,
      geneProcessors: 0,
      workPointsProvided: 1500,
    });
    check(
      !overComplexity.result.ok &&
        overComplexity.result.totalComplexity === 9 &&
        overComplexity.result.maxComplexity === 6,
      'Gene Assembler enforces complexity cap (9 > 6 without Gene Processors)'
    );

    // Now succeed with 2 Gene Processors (cap 10): robust(-2)+fast(-3)+fire(-2)+slow(+2)+sleepy(+2) = -3 (1.75x hunger)!
    const asmValid = assembleXenogerm(state, {
      name: 'Pyro Vanguard',
      genepackIds: [gpRobustId, gpFastId, gpFireId, gpSlowId, gpSleepyId],
      assemblerPowered: true,
      geneProcessors: 2,
      workPointsProvided: 1500,
    });
    state = asmValid.state;
    check(
      asmValid.result.ok &&
        asmValid.result.xenogerm !== null &&
        asmValid.result.rawMetabolism === -3 &&
        asmValid.result.effectiveMetabolism === -3 &&
        asmValid.result.hungerRateMultiplier === 1.75 &&
        asmValid.result.steelSpent > 0 &&
        asmValid.result.componentsSpent > 0,
      'Balanced Pyro Vanguard xenogerm (-3 metabolism, 1.75x hunger) assembles spending real steel & components'
    );
    const pyroXgId = asmValid.result.xenogerm!.id;

    // Also assemble exact +5 metabolism xenogerm (0.50x hunger)
    const asmSaver = assembleXenogerm(state, {
      name: 'Frugal Hermit',
      genepackIds: [gpSlowId, gpSleepyId, gpDelicateId],
      assemblerPowered: true,
      workPointsProvided: 600,
    });
    state = asmSaver.state;
    check(
      asmSaver.result.ok &&
        asmSaver.result.effectiveMetabolism === 5 &&
        asmSaver.result.hungerRateMultiplier === 0.5,
      'Frugal Hermit xenogerm (+5 metabolism) yields exact 0.50x food consumption'
    );

    // Implant Pyro Vanguard on Elena -> consumes xenogerm + 1 medicine, enters 2-day Coma!
    const medBefore = state.stockpile.medicine;
    const implantRes = implantXenogerm(state, {
      colonistId: recipientId,
      xenogermId: pyroXgId,
      doctorSkill: 11,
    });
    state = implantRes.state;
    check(
      implantRes.result.ok &&
        implantRes.result.implantationComaDays === XENOGERM_COMA_DAYS &&
        implantRes.result.medicineSpent === 1 &&
        state.stockpile.medicine === medBefore - 1 &&
        !state.xenogerms.some((x) => x.id === pyroXgId),
      'Implanting Xenogerm consumes xenogerm & 1 medicine and inflicts 2-day Xenogerm Implantation Coma'
    );

    // During implantation coma: incapacitated, cannot fight or use Fire Spew, cannot be re-implanted
    const comaMods = evaluateColonistGeneModifiers(state, recipientId)!;
    check(
      comaMods.incapacitatedByComa === true &&
        comaMods.workSpeedMultiplier === 0 &&
        comaMods.moveSpeedMultiplier === 0 &&
        comaMods.combatCapable === false &&
        comaMods.canFireSpewNow === false &&
        comaMods.hungerRateMultiplier === 1.75,
      'During 2-day Implantation Coma, colonist is incapacitated while new 1.75x metabolism applies'
    );
    const comaSpew = triggerFireSpewAbility(state, { colonistId: recipientId });
    check(!comaSpew.result.ok, 'Fire Spew cannot be triggered while in Implantation Coma');
    const doubleImplant = implantXenogerm(state, {
      colonistId: recipientId,
      xenogermId: asmSaver.result.xenogerm!.id,
    });
    check(!doubleImplant.result.ok, 'Cannot implant another Xenogerm while colonist is in Coma');

    // Step 1 day -> still in coma (1 day left)
    state = stepBiotechXenogeneticsDaily(state, { days: 1 }).state;
    check(
      evaluateColonistGeneModifiers(state, recipientId)!.implantationComaDays === 1,
      'After 1 day, Implantation Coma has 1 day remaining'
    );

    // Step 2nd day -> wakes up with full active gene modifiers!
    const wakeStep = stepBiotechXenogeneticsDaily(state, { days: 1 });
    state = wakeStep.state;
    const awakeMods = evaluateColonistGeneModifiers(state, recipientId)!;
    check(
      wakeStep.result.wokenFromComaIds.includes(recipientId) &&
        !awakeMods.incapacitatedByComa &&
        awakeMods.combatCapable &&
        awakeMods.xenotypeName === 'Pyro Vanguard' &&
        awakeMods.incomingDamageMultiplier === 0.75 &&
        awakeMods.moveSpeedDelta === 0.4 &&
        awakeMods.hasFireSpew &&
        awakeMods.canFireSpewNow &&
        awakeMods.researchXpMultiplier === 0.75 &&
        awakeMods.restDrainMultiplier === 1.2 &&
        awakeMods.hungerRateMultiplier === 1.75,
      'After 2 days, colonist wakes from Coma with all Pyro Vanguard combat, speed, Fire Spew, and metabolic modifiers active'
    );

    // Trigger Fire Spew cone and verify cooldown enforcement
    const spew1 = triggerFireSpewAbility(state, {
      colonistId: recipientId,
      targetCount: 3,
      targetLabel: 'raider breachers',
    });
    state = spew1.state;
    check(
      spew1.result.ok && spew1.result.totalDamage === 54 && spew1.result.cooldownDays === 1.5,
      'Fire Spew unleashes flame cone damage and enforces 1.5-day cooldown'
    );
    const spewCdFail = triggerFireSpewAbility(state, { colonistId: recipientId });
    check(!spewCdFail.result.ok, 'Fire Spew is blocked while recharging on cooldown');
    state = stepBiotechXenogeneticsDaily(state, { days: 2 }).state;
    check(
      evaluateColonistGeneModifiers(state, recipientId)!.canFireSpewNow === true,
      'Fire Spew becomes ready again after cooldown days elapse'
    );

    // Implant zero-medicine rejection check
    const noMedState = createBiotechXenogeneticsState({ stockpile: { medicine: 0, steel: 500, components: 20, silver: 2000 } });
    let nm = registerBiotechColonist(noMedState, { id: 'col_nomed_test_1', name: 'Maren', endogenes: ['darkvision'] }).state;
    const nmExt = extractColonistGene(nm, { colonistId: 'col_nomed_test_1', extractorPowered: true });
    nm = nmExt.state;
    const nmAsm = assembleXenogerm(nm, {
      name: 'Nightfolk',
      genepackIds: [nmExt.result.genepack!.id],
      assemblerPowered: true,
      workPointsProvided: 500,
    });
    nm = nmAsm.state;
    const nmImp = implantXenogerm(nm, { colonistId: 'col_nomed_test_1', xenogermId: nmAsm.result.xenogerm!.id });
    check(!nmImp.result.ok, 'Xenogerm implantation rejected when colony has 0 medicine (zero freebies)');

    // =========================================================================
    // 5. Heritable Dynasty Child Gene Inheritance (inheritChildGenes)
    // =========================================================================
    const parentA = {
      endogenes: ['robust', 'darkvision', 'great_shooting', 'cold_super_tolerance'] as BiotechGeneId[],
      xenogenes: ['fire_spew'] as BiotechGeneId[], // Non-germline xenogene!
    };
    const parentB = {
      endogenes: ['robust', 'darkvision', 'super_immune', 'sleepy'] as BiotechGeneId[],
      xenogenes: ['psychic_hypersensitive'] as BiotechGeneId[],
    };

    const childSeed1A = inheritChildGenes(parentA, parentB, 64100);
    const childSeed1B = inheritChildGenes(parentA, parentB, 64100);
    check(
      JSON.stringify(childSeed1A) === JSON.stringify(childSeed1B),
      'inheritChildGenes is 100% deterministic for identical parents and seed'
    );
    check(
      childSeed1A.sharedGuaranteedGenes.includes('robust') &&
        childSeed1A.sharedGuaranteedGenes.includes('darkvision') &&
        childSeed1A.inheritedGenes.includes('robust') &&
        childSeed1A.inheritedGenes.includes('darkvision'),
      'Shared germline endogenes (Robust, Darkvision) are 100% inherited by child'
    );
    check(
      !childSeed1A.inheritedGenes.includes('fire_spew') &&
        !childSeed1A.inheritedGenes.includes('psychic_hypersensitive'),
      'Non-germline implanted xenogenes are NOT inherited by dynasty offspring'
    );

    // Check Mendelian variation across seeds for single-parent genes
    const shootingResults = new Set<boolean>();
    for (let s = 1; s <= 24; s += 1) {
      const res = inheritChildGenes(parentA, parentB, 70000 + s);
      shootingResults.add(res.inheritedGenes.includes('great_shooting'));
    }
    check(
      shootingResults.size === 2,
      'Single-parent germline genes show Mendelian probabilistic inheritance across distinct seeds'
    );

    // Metabolic viability floor on extreme parents (would total -11 if all kept -> pruned to >= -5!)
    const extremeChild = inheritChildGenes(
      ['robust', 'very_fast_runner', 'super_immune', 'great_shooting', 'fire_spew'],
      ['robust', 'very_fast_runner', 'super_immune', 'great_shooting', 'fire_spew'],
      64999
    );
    check(
      extremeChild.rawMetabolism >= -5 &&
        extremeChild.effectiveMetabolism >= -5 &&
        extremeChild.prunedForMetabolismGenes.length > 0 &&
        extremeChild.hungerRateMultiplier <= 2.25,
      'inheritChildGenes deterministically prunes excess costly genes so offspring never violate the -5 metabolism floor'
    );

    // =========================================================================
    // 6. Mechanitor Link, Bandwidth Math & All 4 Combat Mechs
    // =========================================================================
    check(COMBAT_MECH_TYPE_IDS.length === 4, 'Exactly 4 Combat Mechs defined');
    check(
      COMBAT_MECH_CATALOG.militor.bandwidthCost === 1 &&
        COMBAT_MECH_CATALOG.scorcher.bandwidthCost === 2 &&
        COMBAT_MECH_CATALOG.tunneler.bandwidthCost === 3 &&
        COMBAT_MECH_CATALOG.diabolus.bandwidthCost === 4,
      'Exact Bandwidth costs match: Militor 1 BW, Scorcher 2 BW, Tunneler 3 BW, Diabolus 4 BW'
    );
    check(
      MECHANITOR_BASE_BANDWIDTH === 6 &&
        BANDWIDTH_PER_BAND_NODE === 3 &&
        BANDWIDTH_PER_MECHLINK_TIER === 3,
      'Mechanitor Bandwidth formula constants match: 6 base + 3 per Band Node / Mechlink tier'
    );

    state = registerBiotechColonist(state, {
      id: mechMasterId,
      name: 'Darius Hale',
      xenotypeName: 'Baseliner',
      endogenes: [],
    }).state;

    // Assign Darius using the 2nd remaining Mechlink in stockpile
    const assignDarius = assignMechanitor(state, { colonistId: mechMasterId });
    state = assignDarius.state;
    check(
      assignDarius.result.ok &&
        assignDarius.result.mechlinkConsumed &&
        assignDarius.result.totalBandwidth === 6 &&
        state.stockpile.mechlinks === 0,
      'assignMechanitor consumes 1 Mechlink and grants 6 base Bandwidth'
    );

    // Assigning another colonist with 0 Mechlinks remaining fails (zero freebies)
    const noLinkAssign = assignMechanitor(state, { colonistId: baselinerId });
    check(!noLinkAssign.result.ok, 'assignMechanitor rejects when 0 Mechlinks remain (zero freebies)');

    // Clear wastepacks before testing exact mech gestation wastepack counts cleanly
    const mechTestBase = createBiotechXenogeneticsState({
      seed: 64200,
      day: 1,
      stockpile: {
        steel: 2500,
        components: 60,
        medicine: 10,
        silver: 2000,
        mechlinks: 1,
        basicSubcores: 2,
        standardSubcores: 2,
        highSubcores: 1,
      },
    });
    let ms = registerBiotechColonist(mechTestBase, {
      id: mechMasterId,
      name: 'Darius Hale',
      xenotypeName: 'Baseliner',
    }).state;
    ms = assignMechanitor(ms, { colonistId: mechMasterId }).state;

    // Gestate Militor (1 BW), Scorcher (2 BW), Tunneler (3 BW) => exact 6/6 BW!
    const gMil = gestateCombatMech(ms, {
      mechanitorId: mechMasterId,
      mechType: 'militor',
      mechName: 'Militor Scout',
      gestatorPowered: true,
    });
    ms = gMil.state;
    check(
      gMil.result.ok &&
        gMil.result.bandwidthCost === 1 &&
        gMil.result.usedBandwidth === 1 &&
        gMil.result.wastepacksGenerated === COMBAT_MECH_CATALOG.militor.gestationWastepacks,
      'Militor gestates (1 BW, basic subcore) and vents 2 Toxic Wastepacks'
    );

    const gSco = gestateCombatMech(ms, {
      mechanitorId: mechMasterId,
      mechType: 'scorcher',
      mechName: 'Scorcher Pyro',
      gestatorPowered: true,
    });
    ms = gSco.state;
    check(
      gSco.result.ok &&
        gSco.result.bandwidthCost === 2 &&
        gSco.result.usedBandwidth === 3 &&
        gSco.result.wastepacksGenerated === COMBAT_MECH_CATALOG.scorcher.gestationWastepacks,
      'Scorcher gestates (2 BW, standard subcore) and vents 4 Toxic Wastepacks'
    );

    const gTun = gestateCombatMech(ms, {
      mechanitorId: mechMasterId,
      mechType: 'tunneler',
      mechName: 'Tunneler Bulwark',
      gestatorPowered: true,
    });
    ms = gTun.state;
    check(
      gTun.result.ok &&
        gTun.result.bandwidthCost === 3 &&
        gTun.result.usedBandwidth === 6 &&
        gTun.result.wastepacksGenerated === COMBAT_MECH_CATALOG.tunneler.gestationWastepacks,
      'Tunneler gestates (3 BW, standard subcore) filling 6/6 Bandwidth and venting 6 Toxic Wastepacks'
    );

    // Bandwidth enforcement: at 6/6 BW, another Militor (1 BW) MUST be blocked!
    const steelBeforeBwBlock = ms.stockpile.steel;
    const bwBlocked = gestateCombatMech(ms, {
      mechanitorId: mechMasterId,
      mechType: 'militor',
      gestatorPowered: true,
    });
    check(
      !bwBlocked.result.ok && bwBlocked.state.stockpile.steel === steelBeforeBwBlock,
      'Mechanitor Bandwidth strictly blocks 7th BW unit when at 6/6 capacity with zero material loss'
    );

    // Install 1 Band Node (+3 BW -> 9 BW) -> still cannot fit Diabolus (4 BW needs 10 total!)
    const bn1 = installBandNode(ms, { mechanitorId: mechMasterId, count: 1, availablePowerW: 400 });
    ms = bn1.state;
    check(
      bn1.result.ok && bn1.result.totalBandwidth === 9 && bn1.result.steelSpent === 50 && bn1.result.componentsSpent === 2,
      'Installing 1 Band Node spends real steel & components and raises Bandwidth 6 -> 9 BW'
    );
    const diaBlocked9 = gestateCombatMech(ms, {
      mechanitorId: mechMasterId,
      mechType: 'diabolus',
      gestatorPowered: true,
    });
    check(!diaBlocked9.result.ok, 'Diabolus (4 BW) still blocked at 6/9 BW (only 3 BW free)');

    // Upgrade Mechlink Tier 1 -> 2 (+3 BW -> 12 BW) -> Diabolus (4 BW) now fits (10/12 BW)!
    const upgTier = upgradeMechlinkTier(ms, { mechanitorId: mechMasterId });
    ms = upgTier.state;
    check(
      upgTier.result.ok && upgTier.result.newTier === 2 && upgTier.result.totalBandwidth === 12,
      'Upgrading Mechlink to Tier 2 raises Bandwidth 9 -> 12 BW'
    );

    // Reject unpowered Gestator for Diabolus
    const unpowDia = gestateCombatMech(ms, {
      mechanitorId: mechMasterId,
      mechType: 'diabolus',
      gestatorPowered: false,
    });
    check(!unpowDia.result.ok, 'Unpowered Mech Gestator rejects Diabolus gestation');

    const gDia = gestateCombatMech(ms, {
      mechanitorId: mechMasterId,
      mechType: 'diabolus',
      mechName: 'Diabolus Prime',
      gestatorPowered: true,
      availablePowerW: 700,
    });
    ms = gDia.state;
    check(
      gDia.result.ok &&
        gDia.result.bandwidthCost === 4 &&
        gDia.result.usedBandwidth === 10 &&
        gDia.result.totalBandwidth === 12 &&
        gDia.result.wastepacksGenerated === COMBAT_MECH_CATALOG.diabolus.gestationWastepacks &&
        ms.wastepacksStored === 22, // 2 + 4 + 6 + 10 = 22
      'Diabolus gestates (4 BW, high subcore) reaching 10/12 BW and totaling 22 Toxic Wastepacks'
    );

    // Subcore crafting verification (zero freebies)
    const craftSubFail = craftMechSubcore(ms, { tier: 'high', encoderPowered: false });
    check(!craftSubFail.result.ok, 'Subcore fabrication fails when unpowered');
    const craftSubOk = craftMechSubcore(ms, { tier: 'high', encoderPowered: true, availablePowerW: 800 });
    ms = craftSubOk.state;
    check(
      craftSubOk.result.ok && ms.stockpile.highSubcores === 1,
      'Powered Subcore fabrication spends steel & components to produce a High Subcore'
    );

    // Recharge generates authentic Toxic Wastepacks
    const drainedStep = stepBiotechXenogeneticsDaily(ms, {
      days: 1,
      freezerPowered: true,
      freezerTempC: -10,
      freezerCapacity: 50,
      autoRechargeMechs: false,
    });
    ms = drainedStep.state;
    const diaId = gDia.result.mech!.id;
    const unpowRech = rechargeCombatMech(ms, { mechId: diaId, rechargerPowered: false });
    check(!unpowRech.result.ok, 'Unpowered Mech Recharger rejects recharging');
    const rechOk = rechargeCombatMech(ms, { mechId: diaId, rechargerPowered: true, availablePowerW: 500 });
    ms = rechOk.state;
    check(
      rechOk.result.ok &&
        rechOk.result.energyAfter === 100 &&
        rechOk.result.wastepacksGenerated === COMBAT_MECH_CATALOG.diabolus.rechargeWastepacks &&
        ms.wastepacksStored === 27,
      'Recharging Diabolus restores 100% energy and vents 5 Toxic Wastepacks (total 27)'
    );

    // =========================================================================
    // 7. Toxic Wastepacks: Freezer Storage vs Daily Deterioration & Atomizer
    // =========================================================================
    // Frozen storage preserves all 27 wastepacks over 10 days with ZERO pollution!
    const frozen10 = stepBiotechXenogeneticsDaily(ms, {
      days: 10,
      freezerPowered: true,
      freezerTempC: -8,
      freezerCapacity: 40,
    });
    check(
      frozen10.result.wastepacksRuptured === 0 &&
        frozen10.result.tilePollutionAfterPct === 0 &&
        frozen10.result.pollutionMoodPenalty === 0 &&
        !frozen10.result.toxicFalloutActive &&
        frozen10.state.wastepacksStored === 27,
      'Powered below-zero freezer preserves all 27 Toxic Wastepacks for 10 days with 0% pollution'
    );

    // Partial freezer overflow: capacity 20 out of 27 -> 7 unrefrigerated deteriorate!
    const overflowStep = stepBiotechXenogeneticsDaily(ms, {
      days: 1,
      freezerPowered: true,
      freezerTempC: -6,
      freezerCapacity: 20,
    });
    check(
      overflowStep.result.frozenWastepacks === 20 &&
        overflowStep.result.unrefrigeratedWastepacks === 7 &&
        overflowStep.result.wastepacksRuptured >= 2 &&
        overflowStep.result.tilePollutionAfterPct > 0 &&
        overflowStep.result.pollutionMoodPenalty < 0,
      'Unrefrigerated freezer overflow packs rupture daily and inflict real Tile Pollution & mood penalty'
    );

    // Total freezer failure (unpowered): all 27 packs deteriorate across 6 days -> Toxic Fallout!
    const unfrState = configureWastepackFreezer(ms, {
      freezerCapacity: 40,
      freezerPowered: false,
      freezerTempC: 22,
    });
    const meltdown = stepBiotechXenogeneticsDaily(unfrState, { days: 6 });
    check(
      meltdown.result.wastepacksRuptured >= 15 &&
        meltdown.result.tilePollutionAfterPct >= 50 &&
        meltdown.result.toxicFalloutActive === true &&
        meltdown.result.pollutionMoodPenalty <= -10 &&
        meltdown.result.colonyToxicBuildupPct > 0,
      'Unrefrigerated Toxic Wastepacks deteriorate into Heavy Pollution (>= 50%), triggering Toxic Fallout & severe mood penalty'
    );

    // Atomizer tests (zero freebies: requires >= 800W & >= 120 work/pack, causes ZERO pollution!)
    const atomUnpow = atomizeWastepacks(ms, {
      count: 5,
      atomizerPowered: false,
      availablePowerW: 0,
      workPointsProvided: 1000,
    });
    check(!atomUnpow.result.ok, 'Unpowered Wastepack Atomizer is rejected');

    const atomLowPower = atomizeWastepacks(ms, {
      count: 5,
      atomizerPowered: true,
      availablePowerW: ATOMIZER_POWER_W - 100,
      workPointsProvided: 1000,
    });
    check(!atomLowPower.result.ok, 'Underpowered Wastepack Atomizer (< 800 W) is rejected');

    const atomLowWork = atomizeWastepacks(ms, {
      count: 5,
      atomizerPowered: true,
      availablePowerW: 900,
      workPointsProvided: ATOMIZER_WORK_PER_PACK - 10,
    });
    check(!atomLowWork.result.ok, 'Wastepack Atomizer rejects insufficient work points (zero freebies)');

    const atomOk = atomizeWastepacks(ms, {
      count: 10,
      atomizerPowered: true,
      availablePowerW: 900,
      workPointsProvided: 600, // enough for exactly 5 packs (5 * 120 = 600)
    });
    check(
      atomOk.result.ok &&
        atomOk.result.atomizedCount === 5 &&
        atomOk.result.workSpent === 600 &&
        atomOk.result.wastepacksRemaining === 22 &&
        atomOk.result.tilePollutionPct === 0,
      'Wastepack Atomizer caps disposal by real work provided (5 packs for 600 work) with 0% tile pollution'
    );

    // Bagging polluted ground requires real labor and returns real wastepacks (zero free cleanup!)
    const bagFail = bagPollutedTerrain(meltdown.state, { workPointsProvided: 20 });
    check(!bagFail.result.ok, 'Bagging polluted terrain fails with insufficient labor');
    const bagOk = bagPollutedTerrain(meltdown.state, { packsToBag: 3, workPointsProvided: 360 });
    check(
      bagOk.result.ok &&
        bagOk.result.packsCreated === 3 &&
        bagOk.result.tilePollutionPct < meltdown.state.tilePollutionPct &&
        bagOk.state.wastepacksStored === meltdown.state.wastepacksStored + 3,
      'Bagging polluted terrain lowers pollution only by converting it back into real stored Toxic Wastepacks'
    );

    // =========================================================================
    // 8. Zero Trade Arbitrage Across All Biotech Items & Skills
    // =========================================================================
    let allNoArbitrage = true;
    for (const itemId of BIOTECH_TRADE_ITEM_IDS) {
      for (const skill of [0, 6, 12, 20]) {
        const q = computeBiotechMarketQuote(itemId, 1, skill);
        if (q.unitBuyPrice <= q.unitSellPrice || q.spreadRatio < 0.15) {
          allNoArbitrage = false;
        }
      }
    }
    check(
      allNoArbitrage,
      'Strict zero-arbitrage holds across all 6 Biotech trade items and Social skills 0..20 (buyPrice > sellPrice)'
    );

    // =========================================================================
    // 9. 32-Char Colonist ID Lossless Compact Save (< 2.5 KB) & Dual Deserialize
    // =========================================================================
    // Attach a 32-char colonist ID and Mechanitor + Mech + Pollution to rich state
    let rich = ms;
    rich = registerBiotechColonist(rich, {
      id: exact32CharId,
      name: 'Lyra Chen',
      xenotypeName: 'Starborn Mystic',
      endogenes: ['psychic_hypersensitive', 'cold_super_tolerance', 'darkvision'],
      xenogenes: ['great_shooting', 'super_immune', 'slow_study'],
    }).state;
    const richExt = extractColonistGene(rich, {
      colonistId: exact32CharId,
      targetGeneId: 'psychic_hypersensitive',
      extractorPowered: true,
    });
    rich = richExt.state;
    rich = stepBiotechXenogeneticsDaily(rich, {
      days: 1,
      freezerPowered: false,
      freezerTempC: 20,
      freezerCapacity: 0,
    }).state;

    const richJson = serializeBiotechXenogeneticsForSave(rich);
    richSaveBytes = utf8Bytes(richJson);
    check(
      richSaveBytes > 0 && richSaveBytes < BIOTECH_XENOGENETICS_MAX_SAVE_BYTES,
      `Rich biotech colony compact save is ${richSaveBytes} B (strictly < ${BIOTECH_XENOGENETICS_MAX_SAVE_BYTES} B)`
    );
    check(
      getBiotechXenogeneticsSaveBytes(rich) === richSaveBytes,
      'getBiotechXenogeneticsSaveBytes matches exact UTF-8 byte length'
    );

    // Deserialize from JSON string
    const fromString = deserializeBiotechXenogeneticsFromSave(richJson);
    // Deserialize from parsed compact object!
    const fromParsedObj = deserializeBiotechXenogeneticsFromSave(JSON.parse(richJson));

    check(
      serializeBiotechXenogeneticsForSave(fromString) === richJson,
      'JSON string round-trip save/reload is 100% lossless and byte-identical'
    );
    check(
      serializeBiotechXenogeneticsForSave(fromParsedObj) === richJson,
      'Parsed compact object round-trip save/reload is 100% lossless and byte-identical'
    );

    const restored32 = fromString.colonists.find((c) => c.id === exact32CharId);
    const restored32Obj = fromParsedObj.colonists.find((c) => c.id === exact32CharId);
    check(
      restored32 !== undefined &&
        restored32.id === exact32CharId &&
        restored32.id.length === 32 &&
        restored32Obj !== undefined &&
        restored32Obj.id === exact32CharId,
      'Exact 32-char colonist ID survives both JSON string and parsed-object save/reload with ZERO truncation'
    );
    check(
      restored32!.endogenes.join(',') === 'psychic_hypersensitive,cold_super_tolerance,darkvision' &&
        restored32!.xenogenes.join(',') === 'super_immune,great_shooting,slow_study',
      'Colonist endogenes and xenogenes survive compact bitmask serialization losslessly'
    );
    check(
      fromString.mechs.every((m) => m.mechanitorId === mechMasterId) &&
        fromString.mechs.length === 4 &&
        computeMechanitorBandwidth(fromString, mechMasterId).usedBandwidth === 10 &&
        computeMechanitorBandwidth(fromString, mechMasterId).totalBandwidth === 12,
      'All 4 combat mechs and 27-char Mechanitor IDs & Bandwidth restore losslessly'
    );
    const zeroFieldState = stepBiotechXenogeneticsDaily(
      configureWastepackFreezer(rich, { freezerTempC: 0, freezerPowered: true, freezerCapacity: 50 }),
      { days: 4, autoRechargeMechs: false }
    ).state;
    const zeroReloaded = deserializeBiotechXenogeneticsFromSave(
      serializeBiotechXenogeneticsForSave(zeroFieldState)
    );
    check(
      zeroReloaded.freezerTempC === 0 && zeroReloaded.mechs.some((m) => m.energyPct === 0),
      'Zero numeric values (0 C freezer temp and 0% mech energy) restore losslessly without fallback clobbering'
    );
    check(
      fromString.tilePollutionPct === rich.tilePollutionPct &&
        fromString.wastepacksStored === rich.wastepacksStored &&
        fromString.pollutionMoodPenalty === rich.pollutionMoodPenalty,
      'Wastepack count, tile pollution %, and mood penalty restore losslessly'
    );

    // Extreme Max-Cap Save Budget Stress Test (10 colonists w/ 32-char IDs, 12 genepacks, 6 xenogerms, 10 mechs!)
    let maxCap = createBiotechXenogeneticsState({
      seed: 64999,
      day: 42,
      stockpile: {
        steel: 9000,
        components: 300,
        medicine: 50,
        silver: 50000,
        mechlinks: 5,
        basicSubcores: 10,
        standardSubcores: 10,
        highSubcores: 10,
      },
    });
    for (let i = 0; i < MAX_BIOTECH_COLONISTS; i += 1) {
      const longId = `col_1767054829104_stressid_000${i}`.slice(0, 32);
      maxCap = registerBiotechColonist(maxCap, {
        id: longId,
        name: `Colonist Vanguard ${i + 1}`,
        xenotypeName: `Custom Lineage ${i + 1}`,
        endogenes: ['robust', 'darkvision', 'cold_super_tolerance'],
        xenogenes: ['great_shooting', 'slow_study'],
        isMechanitor: i < 2,
        mechlinkTier: i < 2 ? 4 : 0,
        bandNodesLinked: i < 2 ? 6 : 0,
      }).state;
    }
    for (let i = 0; i < MAX_GENEPACKS; i += 1) {
      maxCap = purchaseGenepack(maxCap, { geneIds: [BIOTECH_GENE_IDS[i]], socialSkill: 10 }).state;
    }
    for (let i = 0; i < MAX_XENOGERMS; i += 1) {
      maxCap = assembleXenogerm(maxCap, {
        name: `Strike Frame ${i + 1}`,
        genepackIds: [maxCap.genepacks[i % 9].id, maxCap.genepacks[9].id],
        assemblerPowered: true,
        geneProcessors: 2,
        workPointsProvided: 1200,
      }).state;
    }
    const maxMaster0 = maxCap.colonists[0].id;
    const maxMaster1 = maxCap.colonists[1].id;
    const mechCycle: CombatMechTypeId[] = ['militor', 'scorcher', 'tunneler', 'diabolus'];
    for (let i = 0; i < MAX_COMBAT_MECHS; i += 1) {
      maxCap = gestateCombatMech(maxCap, {
        mechanitorId: i < 5 ? maxMaster0 : maxMaster1,
        mechType: mechCycle[i % 4],
        mechName: `Unit Delta ${i + 1}`,
        gestatorPowered: true,
        availablePowerW: 900,
      }).state;
    }
    maxCap = stepBiotechXenogeneticsDaily(maxCap, { days: 2 }).state;
    const maxCapJson = serializeBiotechXenogeneticsForSave(maxCap);
    maxCapSaveBytes = utf8Bytes(maxCapJson);
    const maxCapReloaded = deserializeBiotechXenogeneticsFromSave(maxCapJson);
    check(
      maxCapSaveBytes < BIOTECH_XENOGENETICS_MAX_SAVE_BYTES,
      `Extreme max-cap colony save (10 colonists/12 genepacks/6 xenogerms/10 mechs) is ${maxCapSaveBytes} B (< ${BIOTECH_XENOGENETICS_MAX_SAVE_BYTES} B)`
    );
    check(
      maxCapReloaded.colonists.length === MAX_BIOTECH_COLONISTS &&
        maxCapReloaded.colonists.every((c) => c.id.length === 31 || c.id.length === 32) &&
        maxCapReloaded.genepacks.length === MAX_GENEPACKS &&
        maxCapReloaded.xenogerms.length === MAX_XENOGERMS &&
        maxCapReloaded.mechs.length === MAX_COMBAT_MECHS,
      'Extreme max-cap reload preserves all 10 colonists (full 31-32 char IDs), 12 genepacks, 6 xenogerms, and 10 combat mechs'
    );

    // Corrupt input fallback safety
    const corruptReload = deserializeBiotechXenogeneticsFromSave('{{{invalid_json');
    const nullReload = deserializeBiotechXenogeneticsFromSave(null);
    check(
      corruptReload.day === 1 && nullReload.day === 1 && corruptReload.colonists.length === 0,
      'Corrupt or null save inputs safely fall back to fresh state without throwing'
    );

    // =========================================================================
    // 10. Plain-English Digest, Zero Raw snake_case & Determinism/Purity Audit
    // =========================================================================
    // Feed hostile snake_case names to verify sanitizer eliminates all leaks
    let hostile = registerBiotechColonist(rich, {
      id: 'col_hostile_snake_test_999',
      name: 'very_fast_runner_doc',
      xenotypeName: 'toxic_fallout_mutant',
      endogenes: ['very_fast_runner', 'psychic_hypersensitive'],
    }).state;
    const hExt = extractColonistGene(hostile, {
      colonistId: 'col_hostile_snake_test_999',
      targetGeneId: 'very_fast_runner',
      extractorPowered: true,
    });
    hostile = hExt.state;
    const digest = getBiotechXenogeneticsDigest(hostile);

    check(
      digest.headline.includes('Biotech Xenogenetics & Mechanitor Command') &&
        digest.activeMechCount === 4 &&
        digest.mechanitorCount === 1 &&
        digest.totalCombatPower === 490 && // 40 + 85 + 135 + 230
        digest.alerts.some((a) => a.includes('Genes Regrowing')) &&
        digest.alerts.some((a) => a.includes('unrefrigerated') || a.includes('Pollution')),
      'Plain-English digest accurately surfaces mechanitor power (490), active mechs, regrowth lethality warnings, and pollution alerts'
    );

    const allUserStrings: string[] = [
      digest.headline,
      digest.xenogeneticsSummary,
      digest.mechanitorSummary,
      digest.pollutionSummary,
      ...digest.alerts,
      ...digest.colonistLines,
      ...digest.genepackLines,
      ...digest.mechLines,
      ...digest.recentChronicle,
      ...BIOTECH_GENE_IDS.flatMap((id) => [BIOTECH_GENE_CATALOG[id].label, BIOTECH_GENE_CATALOG[id].description]),
      ...COMBAT_MECH_TYPE_IDS.flatMap((id) => [
        COMBAT_MECH_CATALOG[id].label,
        COMBAT_MECH_CATALOG[id].roleLabel,
        COMBAT_MECH_CATALOG[id].description,
      ]),
      ...SUBCORE_TIER_IDS.flatMap((id) => [SUBCORE_TIER_CATALOG[id].label, SUBCORE_TIER_CATALOG[id].description]),
      ...COMBAT_MECH_STATUSES.map((s) => COMBAT_MECH_STATUS_LABELS[s]),
      ...BIOTECH_TRADE_ITEM_IDS.flatMap((id) => [
        BIOTECH_TRADE_CATALOG[id].label,
        BIOTECH_TRADE_CATALOG[id].description,
        computeBiotechMarketQuote(id, 2, 10).summary,
      ]),
      computePollutionEffects(0).summary,
      computePollutionEffects(15).summary,
      computePollutionEffects(35).summary,
      computePollutionEffects(65).summary,
      computePollutionEffects(92).summary,
      ext1.result.summary,
      vanceExtFatal.result.summary,
      asmValid.result.summary,
      tooHeavyMet.result.reason ?? '',
      implantRes.result.summary,
      spew1.result.summary,
      childSeed1A.summary,
      assignDarius.result.summary,
      gDia.result.summary,
      rechOk.result.summary,
      atomOk.result.summary,
      bagOk.result.summary,
      meltdown.result.summary,
      hExt.result.summary,
    ];

    const leakedSnake = allUserStrings.filter((s) => SNAKE_CASE_REGEX.test(s));
    check(
      leakedSnake.length === 0,
      `0 raw snake_case leaks across ${allUserStrings.length} user-facing strings (found: ${leakedSnake.slice(0, 3).join(' | ')})`
    );

    const sanitizedCheck = sanitizePlainEnglishLabel('psychic_hypersensitive_fire_spew', 'Fallback');
    check(
      sanitizedCheck === 'Psychic Hypersensitive Fire Spew' && !SNAKE_CASE_REGEX.test(sanitizedCheck),
      `sanitizePlainEnglishLabel converts snake_case cleanly (got "${sanitizedCheck}")`
    );

    // End-to-end seed determinism check
    const runScenario = (seed: number): string => {
      let s = createBiotechXenogeneticsState({
        seed,
        day: 1,
        stockpile: { steel: 1500, components: 40, medicine: 8, silver: 2500, mechlinks: 1, basicSubcores: 1, standardSubcores: 1, highSubcores: 1 },
      });
      s = registerBiotechColonist(s, {
        id: 'col_det_alpha_1234567890',
        name: 'Avery Cross',
        endogenes: ['robust', 'very_fast_runner', 'great_shooting', 'darkvision'],
      }).state;
      const e = extractColonistGene(s, { colonistId: 'col_det_alpha_1234567890', extractorPowered: true });
      s = e.state;
      s = assignMechanitor(s, { colonistId: 'col_det_alpha_1234567890' }).state;
      s = gestateCombatMech(s, { mechanitorId: 'col_det_alpha_1234567890', mechType: 'scorcher', gestatorPowered: true }).state;
      s = stepBiotechXenogeneticsDaily(s, { days: 2 }).state;
      return serializeBiotechXenogeneticsForSave(s);
    };
    const detA = runScenario(64555);
    const detB = runScenario(64555);
    const detC = runScenario(64556);
    check(detA === detB, 'Identical seed produces 100% byte-identical end-to-end Biotech state');
    check(detA !== detC, 'Different seeds diverge deterministically');

    // Static purity audit on source file
    const srcPath = path.resolve(process.cwd(), 'src/game/systems/rimworldBiotechXenogenetics.ts');
    const srcText = fs.readFileSync(srcPath, 'utf8');
    const forbiddenRng = ['Math', 'random'].join('.');
    const forbiddenBridge = ['liveRuntime', 'Bridge'].join('');
    check(!srcText.includes(forbiddenRng), 'Static audit: 0 Math.random() calls in rimworldBiotechXenogenetics.ts');
    check(!srcText.includes(forbiddenBridge), 'Static audit: 0 runtime-bridge imports in rimworldBiotechXenogenetics.ts');
    check(
      !srcText.includes("from 'react'") && !srcText.includes('from "react"'),
      'Static audit: 0 React/UI imports in rimworldBiotechXenogenetics.ts'
    );
  } finally {
    Math.random = originalRandom;
  }

  const passed = failures.length === 0;
  const summary = passed
    ? `${assertions} assertions passed (12 heritable genes + exact -5..+5 metabolic hunger 2.25x/1.00x/0.50x, Gene Extractor 4d regrowth + lethal double-extraction, Xenogerm assembly -5 floor + 2d implantation coma + Mendelian inheritance, Mechanitor 6+3*N BW + 4 Combat Mechs Militor/Scorcher/Tunneler/Diabolus + Toxic Wastepacks freezer vs rupture pollution/Toxic Fallout + powered Atomizer, zero arbitrage, 32-char ID lossless save ${richSaveBytes}B / max-cap ${maxCapSaveBytes}B < 2.5KB, 0 Math.random, 0 raw snake_case)`
    : `${failures.length}/${assertions} assertions failed: ${failures.slice(0, 6).join(' | ')}`;

  return { passed, assertions, summary };
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1] && process.argv[1].includes('wave64BiotechXenogeneticsCore'));

if (isDirectRun) {
  const res = runWave64BiotechXenogeneticsCoreTests();
  console.log(`${res.passed ? 'PASS' : 'FAIL'} [wave64BiotechXenogeneticsCore]: ${res.summary}`);
  if (!res.passed) {
    process.exit(1);
  }
}
