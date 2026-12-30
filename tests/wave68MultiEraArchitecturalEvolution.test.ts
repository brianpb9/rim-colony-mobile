import fs from 'node:fs';
import path from 'node:path';
import {
  ARCHITECTURAL_MAX_SALVAGE_RATIO,
  ARCHITECTURAL_RESOURCE_SILVER_VALUE,
  CIVILIZATION_WING_CATALOG,
  CIVILIZATION_WING_IDS,
  MAX_COPIES_PER_CIVILIZATION_WING,
  MULTI_ERA_BIOMES,
  MULTI_ERA_BIOME_PROFILES,
  MULTI_ERA_COMPACT_SAVE_MAX_BYTES,
  MULTI_ERA_MATERIAL_TIERS,
  MULTI_ERA_MATERIAL_TIER_ORDER,
  MULTI_ERA_RICH_SAVE_MAX_BYTES,
  commissionWingConstruction,
  createMultiEraArchitectureState,
  deserializeMultiEraArchitectureFromSave,
  evaluateArchitecturalUpgradeCost,
  evaluateMultiEraCityEvolutionPlan,
  formatArchitecturalPlainEnglishLabel,
  getMultiEraArchitectureDigest,
  getMultiEraArchitectureSaveBytes,
  retrofitBiomeThermalInsulation,
  salvageArchitecturalTiles,
  salvageCivilizationWing,
  serializeMultiEraArchitectureForSave,
  stepMultiEraArchitectureDaily,
  upgradeColonyArchitecturalTier,
  verifyArchitecturalZeroArbitrage,
  type CivilizationWingId,
  type MultiEraArchitectureState,
  type MultiEraBiome,
  type MultiEraMaterialTierId,
} from '../src/game/systems/architecturalEvolution';

const SNAKE_CASE_REGEX = /\b[a-z]+_[a-z0-9_]+\b/;

export function runWave68MultiEraArchitecturalEvolutionTests(): {
  passed: boolean;
  assertions: number;
  summary: string;
} {
  let assertions = 0;
  const failures: string[] = [];
  let richBytesObserved = 0;
  let compactBytesObserved = 0;
  let stressRichBytes = 0;
  let stressCompactBytes = 0;

  const check = (cond: boolean, message: string): void => {
    assertions += 1;
    if (!cond) {
      failures.push(message);
    }
  };

  // Poison non-deterministic RNG across the entire suite
  const originalRandom = Math.random;
  Math.random = () => {
    throw new Error(
      'Forbidden non-deterministic RNG invoked inside Multi-Era Architectural Evolution'
    );
  };

  const userFacingStrings: string[] = [];
  const collect = (...items: Array<string | null | undefined>): void => {
    for (const item of items) {
      if (typeof item === 'string' && item.length > 0) {
        userFacingStrings.push(item);
      }
    }
  };

  try {
    // =========================================================================
    // 1. 5-Tier Architectural Material Evolution (Wood -> Crystal-Alloy)
    // =========================================================================
    check(
      MULTI_ERA_MATERIAL_TIER_ORDER.length === 5,
      'Must expose all 5 architectural material tiers'
    );
    check(
      MULTI_ERA_MATERIAL_TIER_ORDER.join('>') ===
        'wood>stone>steel>bio_alloy>crystal_alloy',
      'Material tier order must be wood -> stone -> steel -> bio_alloy -> crystal_alloy'
    );

    const wood = MULTI_ERA_MATERIAL_TIERS.wood;
    const stone = MULTI_ERA_MATERIAL_TIERS.stone;
    const steel = MULTI_ERA_MATERIAL_TIERS.steel;
    const bio = MULTI_ERA_MATERIAL_TIERS.bio_alloy;
    const crystal = MULTI_ERA_MATERIAL_TIERS.crystal_alloy;

    check(
      wood.label === 'Timber Frontier' &&
        wood.wallHp === 140 &&
        wood.coverPct === 55 &&
        wood.beautyBonus === 0 &&
        !wood.fireproof &&
        !wood.breachResistant &&
        wood.selfRepairHpPerSec === 0,
      'Wood tier matches Timber Frontier (140 HP, 55% cover, beauty +0)'
    );
    check(
      stone.label === 'Masonry Keep' &&
        stone.wallHp === 320 &&
        stone.coverPct === 75 &&
        stone.beautyBonus === 2 &&
        stone.fireproof &&
        !stone.breachResistant,
      'Stone tier matches Masonry Keep (320 HP, 75% cover, beauty +2, fireproof)'
    );
    check(
      steel.label === 'Reinforced Citadel' &&
        steel.wallHp === 460 &&
        steel.coverPct === 75 &&
        steel.beautyBonus === 3 &&
        steel.fireproof &&
        steel.breachResistant &&
        steel.selfRepairHpPerSec === 0,
      'Steel tier matches Reinforced Citadel (460 HP, 75% cover, beauty +3, breach-resistant)'
    );
    check(
      bio.label === 'Living Bio-Alloy Bulwark' &&
        bio.wallHp === 580 &&
        bio.coverPct === 75 &&
        bio.selfRepairHpPerSec === 3 &&
        bio.beautyBonus === 5 &&
        bio.requiresXenoDecoding,
      'Bio-Alloy tier matches Living Bio-Alloy Bulwark (580 HP, 75% cover, +3 HP/s self-repair, beauty +5, Xeno-Decoding)'
    );
    check(
      crystal.label === 'Photonic Crystal-Alloy Bastion' &&
        crystal.wallHp === 740 &&
        crystal.coverPct === 75 &&
        crystal.selfRepairHpPerSec === 4 &&
        crystal.roomImpressivenessBonusPct === 8 &&
        crystal.thermalInsulationBonusPct === 12 &&
        crystal.beautyBonus === 8 &&
        crystal.requiresZeroPointOrAlienTech &&
        crystal.requiresBossChip &&
        crystal.acceptedBossChips.includes('nano_structuring_chip') &&
        crystal.acceptedBossChips.includes('signal_chip'),
      'Crystal-Alloy tier matches Photonic Crystal-Alloy Bastion (740 HP, 75% cover, +4 HP/s, +8% impressiveness, +12% insulation, beauty +8, Zero-Point + Boss Chip)'
    );

    // Strictly monotonic HP & beauty across all 5 tiers
    for (let i = 1; i < MULTI_ERA_MATERIAL_TIER_ORDER.length; i += 1) {
      const prev = MULTI_ERA_MATERIAL_TIERS[MULTI_ERA_MATERIAL_TIER_ORDER[i - 1]!];
      const curr = MULTI_ERA_MATERIAL_TIERS[MULTI_ERA_MATERIAL_TIER_ORDER[i]!];
      check(
        curr.wallHp > prev.wallHp,
        `Wall HP strictly increases from ${prev.label} (${prev.wallHp}) to ${curr.label} (${curr.wallHp})`
      );
      check(
        curr.beautyBonus > prev.beautyBonus,
        `Wall beauty strictly increases from ${prev.label} (${prev.beautyBonus}) to ${curr.label} (${curr.beautyBonus})`
      );
      check(
        curr.tierRank === prev.tierRank + 1,
        `Tier rank increments strictly by 1 (${prev.tierRank} -> ${curr.tierRank})`
      );
    }

    // Upgrade cost evaluation: strictly increasing step costs + multi-step quote + invalid rejections
    const stepWoodStone = evaluateArchitecturalUpgradeCost('wood', 'stone', 10);
    const stepStoneSteel = evaluateArchitecturalUpgradeCost('stone', 'steel', 10);
    const stepSteelBio = evaluateArchitecturalUpgradeCost('steel', 'bio_alloy', 10);
    const stepBioCrystal = evaluateArchitecturalUpgradeCost('bio_alloy', 'crystal_alloy', 10);
    collect(
      stepWoodStone.summary,
      stepStoneSteel.summary,
      stepSteelBio.summary,
      stepBioCrystal.summary
    );

    check(
      stepWoodStone.valid &&
        stepWoodStone.isSequentialStep &&
        stepWoodStone.stepsRequired === 1 &&
        stepWoodStone.totalCost.stone === 60 &&
        stepWoodStone.totalCost.silver === 20,
      'Wood -> Stone upgrade cost for 10 tiles is exact 60 Stone + 20 Silver'
    );
    check(
      stepStoneSteel.valid &&
        stepStoneSteel.isSequentialStep &&
        stepStoneSteel.totalCost.steel === 100 &&
        stepStoneSteel.totalCost.component === 10 &&
        stepStoneSteel.totalCost.silver === 60,
      'Stone -> Steel upgrade cost for 10 tiles is exact 100 Steel + 10 Components + 60 Silver'
    );
    check(
      stepSteelBio.valid &&
        stepSteelBio.isSequentialStep &&
        stepSteelBio.totalCost.steel === 120 &&
        stepSteelBio.totalCost.component === 20 &&
        stepSteelBio.totalCost.silver === 220,
      'Steel -> Bio-Alloy upgrade cost for 10 tiles is exact 120 Steel + 20 Components + 220 Silver'
    );
    check(
      stepBioCrystal.valid &&
        stepBioCrystal.isSequentialStep &&
        stepBioCrystal.totalCost.steel === 160 &&
        stepBioCrystal.totalCost.component === 30 &&
        stepBioCrystal.totalCost.silver === 600,
      'Bio-Alloy -> Crystal-Alloy upgrade cost for 10 tiles is exact 160 Steel + 30 Components + 600 Silver'
    );
    check(
      stepWoodStone.totalSilverEquivalent < stepStoneSteel.totalSilverEquivalent &&
        stepStoneSteel.totalSilverEquivalent < stepSteelBio.totalSilverEquivalent &&
        stepSteelBio.totalSilverEquivalent < stepBioCrystal.totalSilverEquivalent,
      'Sequential upgrade silver equivalent strictly increases across all 4 transitions'
    );

    const multiStepQuote = evaluateArchitecturalUpgradeCost('wood', 'crystal_alloy', 5);
    collect(multiStepQuote.summary);
    check(
      multiStepQuote.valid &&
        !multiStepQuote.isSequentialStep &&
        multiStepQuote.stepsRequired === 4 &&
        multiStepQuote.stepSequence.join('>') === 'stone>steel>bio_alloy>crystal_alloy' &&
        multiStepQuote.totalCost.stone === 30 &&
        multiStepQuote.totalCost.steel === 190 &&
        multiStepQuote.totalCost.component === 30 &&
        multiStepQuote.totalCost.silver === 450,
      'Multi-step Wood -> Crystal-Alloy quote accurately sums all 4 sequential step costs'
    );

    const invalidDowngrade = evaluateArchitecturalUpgradeCost('steel', 'stone', 10);
    const invalidSameTier = evaluateArchitecturalUpgradeCost('stone', 'stone', 10);
    const invalidZeroTiles = evaluateArchitecturalUpgradeCost('wood', 'stone', 0);
    collect(invalidDowngrade.summary, invalidSameTier.summary, invalidZeroTiles.summary);
    check(!invalidDowngrade.valid && invalidDowngrade.totalSilverEquivalent === 0, 'Downgrade evaluation rejected');
    check(!invalidSameTier.valid && invalidSameTier.totalSilverEquivalent === 0, 'Same-tier evaluation rejected');
    check(!invalidZeroTiles.valid && invalidZeroTiles.totalSilverEquivalent === 0, 'Zero-tile evaluation rejected');

    // =========================================================================
    // 2. Mathematical Zero-Arbitrage Proof (< 70% Salvage Across All Tiers & Wings)
    // =========================================================================
    const zeroArbReport10 = verifyArchitecturalZeroArbitrage(10);
    const zeroArbReport1 = verifyArchitecturalZeroArbitrage(1);
    const zeroArbReport100 = verifyArchitecturalZeroArbitrage(100);
    collect(zeroArbReport10.summary, zeroArbReport1.summary, zeroArbReport100.summary);

    check(
      zeroArbReport10.passed &&
        zeroArbReport10.maxAllowedSalvageRatio === ARCHITECTURAL_MAX_SALVAGE_RATIO &&
        zeroArbReport10.highestObservedSalvageRatio < 0.7 &&
        zeroArbReport10.tiersStrictlyIncreasingCost &&
        zeroArbReport10.sequentialStepsStrictlyIncreasingCost,
      `verifyArchitecturalZeroArbitrage(10) passes with peak salvage ${(zeroArbReport10.highestObservedSalvageRatio * 100).toFixed(1)}% < 70%`
    );
    check(
      zeroArbReport1.passed && zeroArbReport1.highestObservedSalvageRatio < 0.7,
      'Zero-arbitrage holds mathematically at single-tile (1 tile) scale'
    );
    check(
      zeroArbReport100.passed && zeroArbReport100.highestObservedSalvageRatio < 0.7,
      'Zero-arbitrage holds mathematically at megastructure (100 tile) scale'
    );
    check(zeroArbReport10.tierAudits.length === 5, 'Zero-arbitrage report audits all 5 material tiers');
    check(zeroArbReport10.wingAudits.length === 5, 'Zero-arbitrage report audits all 5 megastructure wings');

    for (const audit of zeroArbReport10.tierAudits) {
      check(
        audit.isZeroArbitrage &&
          audit.salvageRatio < 0.7 &&
          audit.cumulativeSalvageRatio < 0.7 &&
          audit.salvageSilverValue < audit.directBuildSilverValue,
        `Tier ${audit.tierLabel} salvage ${(audit.salvageRatio * 100).toFixed(1)}% strictly < 70% of build cost`
      );
      const rawSalvage = salvageArchitecturalTiles(audit.tierId, 10);
      check(
        rawSalvage.silver === 0,
        `Tier ${audit.tierLabel} salvage yields 0 refundable labor silver`
      );
    }

    for (const wingAudit of zeroArbReport10.wingAudits) {
      check(
        wingAudit.isZeroArbitrage &&
          wingAudit.salvageRatio < 0.7 &&
          wingAudit.salvageSilverValue < wingAudit.buildSilverValue,
        `Wing ${wingAudit.wingLabel} salvage ${(wingAudit.salvageRatio * 100).toFixed(1)}% strictly < 70% of build cost`
      );
      const rawWingSalvage = salvageCivilizationWing(wingAudit.wingId);
      check(
        rawWingSalvage.silver === 0,
        `Wing ${wingAudit.wingLabel} salvage yields 0 refundable labor silver`
      );
    }

    // Confirm reference resource values are strictly positive
    check(
      ARCHITECTURAL_RESOURCE_SILVER_VALUE.wood > 0 &&
        ARCHITECTURAL_RESOURCE_SILVER_VALUE.stone > 0 &&
        ARCHITECTURAL_RESOURCE_SILVER_VALUE.steel > 0 &&
        ARCHITECTURAL_RESOURCE_SILVER_VALUE.component > 0 &&
        ARCHITECTURAL_RESOURCE_SILVER_VALUE.silver === 1,
      'All 5 architectural resource silver reference values are strictly positive'
    );

    // =========================================================================
    // 3. Sequential Tier Upgrades, Prerequisite Gates & Atomic Rollbacks
    // =========================================================================
    const starter = createMultiEraArchitectureState({
      seed: 6801,
      day: 1,
      biome: 'temperate',
      upgradedTileCount: 20,
      resources: { wood: 200, stone: 150, steel: 1500, component: 200, silver: 4000 },
      unlockedTech: ['stonecutting', 'electricity', 'metallurgy', 'xeno_decoding', 'zero_point'],
      bossChips: { signal_chip: 1, nano_structuring_chip: 1 },
    });
    const starterSnapshot = JSON.stringify(starter);

    // Default state has zero freebies (0 resources)
    const blankState = createMultiEraArchitectureState();
    check(
      blankState.resources.wood === 0 &&
        blankState.resources.stone === 0 &&
        blankState.resources.steel === 0 &&
        blankState.resources.component === 0 &&
        blankState.resources.silver === 0 &&
        blankState.currentMaterialTier === 'wood',
      'Default MultiEraArchitectureState starts at Timber Frontier with zero free resources'
    );

    // Attempting to skip Wood -> Steel must roll back atomically!
    const skipSteel = upgradeColonyArchitecturalTier(starter, 'steel', { tileCount: 20 });
    collect(skipSteel.result.summary, ...skipSteel.result.missingPrerequisiteLabels);
    check(
      !skipSteel.result.ok &&
        skipSteel.result.rolledBack &&
        skipSteel.result.reasonCode === 'non_sequential_tier' &&
        skipSteel.state.currentMaterialTier === 'wood' &&
        JSON.stringify(skipSteel.state.resources) === JSON.stringify(starter.resources) &&
        JSON.stringify(starter) === starterSnapshot,
      'Skipping Wood -> Steel is rejected with non_sequential_tier and full atomic rollback'
    );

    // Attempting to skip Wood -> Crystal-Alloy must roll back atomically!
    const skipCrystal = upgradeColonyArchitecturalTier(starter, 'crystal_alloy', { tileCount: 20 });
    collect(skipCrystal.result.summary);
    check(
      !skipCrystal.result.ok &&
        skipCrystal.result.rolledBack &&
        skipCrystal.result.reasonCode === 'non_sequential_tier' &&
        skipCrystal.state.currentMaterialTier === 'wood',
      'Skipping Wood -> Crystal-Alloy is rejected with atomic rollback'
    );

    // Missing Stonecutting blocks Wood -> Stone
    const noTechWood = createMultiEraArchitectureState({
      day: 8,
      resources: { stone: 500, silver: 500 },
      unlockedTech: [],
    });
    const noStonecutting = upgradeColonyArchitecturalTier(noTechWood, 'stone', { tileCount: 10 });
    collect(noStonecutting.result.summary, ...noStonecutting.result.missingPrerequisiteLabels);
    check(
      !noStonecutting.result.ok &&
        noStonecutting.result.rolledBack &&
        noStonecutting.result.reasonCode === 'missing_prerequisites' &&
        noStonecutting.result.missingPrerequisiteLabels.includes('Stonecutting') &&
        noStonecutting.state.resources.stone === 500,
      'Wood -> Stone blocked cleanly without Stonecutting tech (zero debit)'
    );

    // Shortfall rollback on Wood -> Stone (has enough Stone but 1 Silver short!)
    const shortStoneState = createMultiEraArchitectureState({
      day: 10,
      resources: { stone: 100, silver: 19 },
      unlockedTech: ['stonecutting'],
    });
    const shortStoneUp = upgradeColonyArchitecturalTier(shortStoneState, 'stone', { tileCount: 10 });
    collect(shortStoneUp.result.summary);
    check(
      !shortStoneUp.result.ok &&
        shortStoneUp.result.rolledBack &&
        shortStoneUp.result.reasonCode === 'insufficient_resources' &&
        shortStoneUp.result.shortfall.silver === 1 &&
        shortStoneUp.result.debited.stone === 0 &&
        shortStoneUp.state.resources.stone === 100 &&
        shortStoneUp.state.resources.silver === 19 &&
        shortStoneUp.state.currentMaterialTier === 'wood',
      'Wood -> Stone rolls back completely when short by 1 Silver (exact conservation)'
    );

    // Valid sequential Wood -> Stone
    const toStone = upgradeColonyArchitecturalTier(starter, 'stone', { tileCount: 20, day: 12 });
    collect(toStone.result.summary);
    check(
      toStone.result.ok &&
        !toStone.result.rolledBack &&
        toStone.state.currentMaterialTier === 'stone' &&
        toStone.result.debited.stone === 120 &&
        toStone.result.debited.silver === 40 &&
        toStone.state.resources.stone === starter.resources.stone - 120 &&
        toStone.state.resources.silver === starter.resources.silver - 40 &&
        toStone.state.activeBonuses.wallHp === 320 &&
        toStone.state.activeBonuses.coverPct === 75 &&
        toStone.state.activeBonuses.wallBeautyBonus === 2,
      'Sequential Wood -> Stone deducts exact 120 Stone + 40 Silver and activates Masonry Keep stats'
    );

    // Stone -> Bio-Alloy skip rejected
    const skipBio = upgradeColonyArchitecturalTier(toStone.state, 'bio_alloy', { tileCount: 20 });
    check(
      !skipBio.result.ok && skipBio.result.reasonCode === 'non_sequential_tier',
      'Skipping Stone -> Bio-Alloy rejected with non_sequential_tier'
    );

    // Missing Metallurgy blocks Stone -> Steel
    const stoneNoMetallurgy = createMultiEraArchitectureState({
      day: 30,
      currentMaterialTier: 'stone',
      resources: { steel: 500, component: 50, silver: 500 },
      unlockedTech: ['stonecutting', 'electricity'],
    });
    const noMetRes = upgradeColonyArchitecturalTier(stoneNoMetallurgy, 'steel', { tileCount: 10 });
    collect(noMetRes.result.summary, ...noMetRes.result.missingPrerequisiteLabels);
    check(
      !noMetRes.result.ok &&
        noMetRes.result.reasonCode === 'missing_prerequisites' &&
        noMetRes.result.missingPrerequisiteLabels.includes('Metallurgy'),
      'Stone -> Steel blocked cleanly when Metallurgy is missing'
    );

    // Valid sequential Stone -> Steel
    const toSteel = upgradeColonyArchitecturalTier(toStone.state, 'steel', { tileCount: 20, day: 34 });
    collect(toSteel.result.summary);
    check(
      toSteel.result.ok &&
        toSteel.state.currentMaterialTier === 'steel' &&
        toSteel.result.debited.steel === 200 &&
        toSteel.result.debited.component === 20 &&
        toSteel.result.debited.silver === 120 &&
        toSteel.state.resources.steel === toStone.state.resources.steel - 200 &&
        toSteel.state.activeBonuses.wallHp === 460 &&
        toSteel.state.activeBonuses.wallBeautyBonus === 3,
      'Sequential Stone -> Steel deducts exact 200 Steel + 20 Components + 120 Silver and activates Reinforced Citadel stats'
    );

    // Missing Alien Xeno-Decoding blocks Steel -> Bio-Alloy
    const steelNoXeno = createMultiEraArchitectureState({
      day: 105,
      currentMaterialTier: 'steel',
      resources: { steel: 600, component: 60, silver: 1000 },
      unlockedTech: ['stonecutting', 'electricity', 'metallurgy'],
    });
    const noXenoRes = upgradeColonyArchitecturalTier(steelNoXeno, 'bio_alloy', { tileCount: 10 });
    collect(noXenoRes.result.summary, ...noXenoRes.result.missingPrerequisiteLabels);
    check(
      !noXenoRes.result.ok &&
        noXenoRes.result.reasonCode === 'missing_prerequisites' &&
        noXenoRes.result.missingPrerequisiteLabels.includes('Alien Xeno-Decoding') &&
        noXenoRes.state.resources.steel === 600,
      'Steel -> Bio-Alloy blocked cleanly without Alien Xeno-Decoding (zero debit)'
    );

    // Valid sequential Steel -> Bio-Alloy
    const toBio = upgradeColonyArchitecturalTier(toSteel.state, 'bio_alloy', { tileCount: 20, day: 108 });
    collect(toBio.result.summary);
    const bioDaily = stepMultiEraArchitectureDaily(toBio.state, { days: 1 });
    collect(bioDaily.result.summary);
    check(
      toBio.result.ok &&
        toBio.state.currentMaterialTier === 'bio_alloy' &&
        toBio.result.debited.steel === 240 &&
        toBio.result.debited.component === 40 &&
        toBio.result.debited.silver === 440 &&
        toBio.state.activeBonuses.wallHp === 580 &&
        toBio.state.activeBonuses.wallSelfRepairHpPerSec === 3 &&
        toBio.state.activeBonuses.wallBeautyBonus === 5 &&
        bioDaily.result.dailyWallSelfRepairCapacityHp === 1800,
      'Sequential Steel -> Bio-Alloy activates 580 HP, +3 HP/s self-repair (1800 HP/day), beauty +5'
    );

    // Bio-Alloy -> Crystal-Alloy prerequisite gates: needs BOTH Zero-Point/Alien Tech AND Signal/Nano Chip
    const bioNoChip = createMultiEraArchitectureState({
      day: 170,
      currentMaterialTier: 'bio_alloy',
      resources: { steel: 800, component: 80, silver: 2000 },
      unlockedTech: ['xeno_decoding', 'zero_point'],
      bossChips: { signal_chip: 0, nano_structuring_chip: 0 },
    });
    const noChipRes = upgradeColonyArchitecturalTier(bioNoChip, 'crystal_alloy', { tileCount: 10 });
    collect(noChipRes.result.summary, ...noChipRes.result.missingPrerequisiteLabels);
    check(
      !noChipRes.result.ok &&
        noChipRes.result.reasonCode === 'missing_prerequisites' &&
        noChipRes.result.missingPrerequisiteLabels.some((l) => l.includes('Chip')),
      'Bio-Alloy -> Crystal-Alloy blocked when Signal Chip and Nano Structuring Chip are both absent'
    );

    const bioNoZeroPoint = createMultiEraArchitectureState({
      day: 170,
      currentMaterialTier: 'bio_alloy',
      resources: { steel: 800, component: 80, silver: 2000 },
      unlockedTech: ['xeno_decoding'],
      bossChips: { signal_chip: 1, nano_structuring_chip: 0 },
    });
    const noZeroPointRes = upgradeColonyArchitecturalTier(bioNoZeroPoint, 'crystal_alloy', { tileCount: 10 });
    collect(noZeroPointRes.result.summary, ...noZeroPointRes.result.missingPrerequisiteLabels);
    check(
      !noZeroPointRes.result.ok &&
        noZeroPointRes.result.reasonCode === 'missing_prerequisites' &&
        noZeroPointRes.result.missingPrerequisiteLabels.includes('Zero-Point Alien Tech'),
      'Bio-Alloy -> Crystal-Alloy blocked when Zero-Point / Alien Tech is absent even with Signal Chip'
    );

    // Succeeds with signal_chip + zero_point, AND succeeds with nano_structuring_chip + alien_tech
    const bioWithSignal = createMultiEraArchitectureState({
      day: 172,
      currentMaterialTier: 'bio_alloy',
      resources: { steel: 400, component: 50, silver: 1000 },
      unlockedTech: ['xeno_decoding', 'zero_point'],
      bossChips: { signal_chip: 1, nano_structuring_chip: 0 },
    });
    const crystalViaSignal = upgradeColonyArchitecturalTier(bioWithSignal, 'crystal_alloy', { tileCount: 10 });
    check(
      crystalViaSignal.result.ok && crystalViaSignal.state.currentMaterialTier === 'crystal_alloy',
      'Bio-Alloy -> Crystal-Alloy succeeds with Zero-Point + Signal Chip'
    );

    const bioWithNano = createMultiEraArchitectureState({
      day: 172,
      currentMaterialTier: 'bio_alloy',
      resources: { steel: 400, component: 50, silver: 1000 },
      unlockedTech: ['xeno_decoding', 'alien_tech'],
      bossChips: { signal_chip: 0, nano_structuring_chip: 1 },
    });
    const crystalViaNano = upgradeColonyArchitecturalTier(bioWithNano, 'crystal_alloy', { tileCount: 10 });
    check(
      crystalViaNano.result.ok && crystalViaNano.state.currentMaterialTier === 'crystal_alloy',
      'Bio-Alloy -> Crystal-Alloy succeeds with Alien Tech + Nano Structuring Chip'
    );

    const toCrystal = upgradeColonyArchitecturalTier(toBio.state, 'crystal_alloy', {
      tileCount: 20,
      day: 175,
    });
    collect(toCrystal.result.summary);
    const crystalDaily = stepMultiEraArchitectureDaily(toCrystal.state, { days: 1 });
    collect(crystalDaily.result.summary);
    check(
      toCrystal.result.ok &&
        toCrystal.state.currentMaterialTier === 'crystal_alloy' &&
        toCrystal.result.debited.steel === 320 &&
        toCrystal.result.debited.component === 60 &&
        toCrystal.result.debited.silver === 1200 &&
        toCrystal.state.activeBonuses.wallHp === 740 &&
        toCrystal.state.activeBonuses.coverPct === 75 &&
        toCrystal.state.activeBonuses.wallSelfRepairHpPerSec === 4 &&
        toCrystal.state.activeBonuses.roomImpressivenessBonusPct === 8 &&
        toCrystal.state.activeBonuses.thermalInsulationBonusPct === 12 &&
        toCrystal.state.activeBonuses.wallBeautyBonus === 8 &&
        crystalDaily.result.dailyWallSelfRepairCapacityHp === 2400 &&
        toCrystal.state.counters.tierUpgradesCompleted === 4 &&
        toCrystal.state.counters.totalTilesUpgraded === 80,
      'Sequential Bio-Alloy -> Crystal-Alloy activates 740 HP, +4 HP/s (2400 HP/day), +8% impressiveness, +12% insulation, beauty +8'
    );

    // Repeat upgrade on already max tier rejected cleanly
    const repeatMax = upgradeColonyArchitecturalTier(toCrystal.state, 'crystal_alloy', { tileCount: 10 });
    collect(repeatMax.result.summary);
    check(
      !repeatMax.result.ok && repeatMax.result.reasonCode === 'already_at_or_above_tier',
      'Repeating Crystal-Alloy upgrade rejected with already_at_or_above_tier'
    );

    // =========================================================================
    // 4. All 5 Specialized Megastructure Wings + Atomic Rollback + Bonuses
    // =========================================================================
    check(CIVILIZATION_WING_IDS.length === 5, 'Catalog exposes all 5 specialized civilization wings');
    for (const wingId of CIVILIZATION_WING_IDS) {
      const spec = CIVILIZATION_WING_CATALOG[wingId];
      check(Boolean(spec), `Wing spec ${wingId} exists`);
      check(
        spec.width >= 9 && spec.height >= 7 && spec.interiorArea === (spec.width - 2) * (spec.height - 2),
        `Wing ${spec.label} is a true monumental wing (${spec.width}x${spec.height})`
      );
      check(spec.constructionSteps >= 4, `Wing ${spec.label} requires multi-step construction (${spec.constructionSteps} steps)`);
      check(spec.keyFixtures.length >= 3, `Wing ${spec.label} specifies >= 3 iconic fixtures`);
      check(
        spec.cost.stone + spec.cost.steel + spec.cost.component + spec.cost.silver > 0,
        `Wing ${spec.label} has real positive material cost (zero freebies)`
      );
    }

    // Exact fixture & bonus specs per wing
    check(
      CIVILIZATION_WING_CATALOG.hospital_wing.keyFixtures.includes('Hospital Beds') &&
        CIVILIZATION_WING_CATALOG.hospital_wing.keyFixtures.includes('Vitals Monitors') &&
        CIVILIZATION_WING_CATALOG.hospital_wing.keyFixtures.includes('Sterile Floor') &&
        CIVILIZATION_WING_CATALOG.hospital_wing.bonuses.immunityGainBonusPct === 15 &&
        CIVILIZATION_WING_CATALOG.hospital_wing.bonuses.surgeryQualityBonusPct === 15,
      'Hospital Wing matches Hospital Beds + Vitals Monitors + Sterile Floor (+15% immunity & surgery quality)'
    );
    check(
      CIVILIZATION_WING_CATALOG.throne_sanctuary.keyFixtures.includes('Royal Throne') &&
        CIVILIZATION_WING_CATALOG.throne_sanctuary.keyFixtures.includes('Altar') &&
        CIVILIZATION_WING_CATALOG.throne_sanctuary.keyFixtures.includes('Reliquary') &&
        CIVILIZATION_WING_CATALOG.throne_sanctuary.bonuses.majestyBonusPct === 18 &&
        CIVILIZATION_WING_CATALOG.throne_sanctuary.bonuses.ritualQualityBonusPct === 18,
      'Throne Sanctuary matches Royal Throne + Altar + Reliquary (+18% majesty & ritual quality)'
    );
    check(
      CIVILIZATION_WING_CATALOG.academy_university.keyFixtures.includes('School Desks') &&
        CIVILIZATION_WING_CATALOG.academy_university.keyFixtures.includes('Research Bench') &&
        CIVILIZATION_WING_CATALOG.academy_university.keyFixtures.includes('Multi-Analyzer') &&
        CIVILIZATION_WING_CATALOG.academy_university.keyFixtures.includes('Bookshelf') &&
        CIVILIZATION_WING_CATALOG.academy_university.bonuses.childSchoolingSpeedBonusPct === 22 &&
        CIVILIZATION_WING_CATALOG.academy_university.bonuses.researchSpeedBonusPct === 22,
      'Grand Academy matches School Desks + Research Bench + Multi-Analyzer + Bookshelf (+22% schooling & research)'
    );
    check(
      CIVILIZATION_WING_CATALOG.biotech_gene_lab.keyFixtures.includes('Gene Extractor') &&
        CIVILIZATION_WING_CATALOG.biotech_gene_lab.keyFixtures.includes('Assembler') &&
        CIVILIZATION_WING_CATALOG.biotech_gene_lab.keyFixtures.includes('Mech Gestator') &&
        CIVILIZATION_WING_CATALOG.biotech_gene_lab.keyFixtures.includes('Wastepack Freezer') &&
        CIVILIZATION_WING_CATALOG.biotech_gene_lab.bonuses.mechGestationEfficiencyBonusPct === 15 &&
        CIVILIZATION_WING_CATALOG.biotech_gene_lab.bonuses.geneExtractionEfficiencyBonusPct === 15 &&
        CIVILIZATION_WING_CATALOG.biotech_gene_lab.bonuses.pollutionContainmentBonusPct === 15,
      'Biotech Gene Lab matches Gene Extractor + Assembler + Mech Gestator + Wastepack Freezer (+15% gestation/extraction/pollution)'
    );
    check(
      CIVILIZATION_WING_CATALOG.orbital_spaceport.keyFixtures.includes('Modular Starship') &&
        CIVILIZATION_WING_CATALOG.orbital_spaceport.keyFixtures.includes('Gravship Pad') &&
        CIVILIZATION_WING_CATALOG.orbital_spaceport.keyFixtures.includes('Comms Console') &&
        CIVILIZATION_WING_CATALOG.orbital_spaceport.keyFixtures.includes('Transport Pods') &&
        CIVILIZATION_WING_CATALOG.orbital_spaceport.bonuses.launchPrepReductionPct === 15 &&
        CIVILIZATION_WING_CATALOG.orbital_spaceport.bonuses.interWorldReadinessBonusPct === 15,
      'Orbital Spaceport matches Modular Starship + Gravship Pad + Comms Console + Transport Pods (-15% launch prep & +15% readiness)'
    );

    // Tier-too-low rejection (Orbital Spaceport requires bio_alloy, fails in steel)
    const steelColony = createMultiEraArchitectureState({
      day: 80,
      currentMaterialTier: 'steel',
      resources: { wood: 500, stone: 500, steel: 1500, component: 100, silver: 3000 },
      unlockedTech: ['stonecutting', 'electricity', 'metallurgy', 'transport_pods', 'starship'],
    });
    const orbTooLow = commissionWingConstruction(steelColony, 'orbital_spaceport');
    collect(orbTooLow.result.summary, ...orbTooLow.result.missingPrerequisiteLabels);
    check(
      !orbTooLow.result.ok &&
        orbTooLow.result.rolledBack &&
        orbTooLow.result.reasonCode === 'tier_too_low' &&
        orbTooLow.state.resources.steel === 1500,
      'Orbital Spaceport rejected in Reinforced Citadel (requires Living Bio-Alloy Bulwark, zero debit)'
    );

    // Missing tech rejection (Hospital Wing without medicine_craft)
    const stoneNoMed = createMultiEraArchitectureState({
      day: 20,
      currentMaterialTier: 'stone',
      resources: { wood: 200, stone: 500, steel: 500, component: 50, silver: 1000 },
      unlockedTech: ['stonecutting', 'electricity'],
    });
    const hospNoMed = commissionWingConstruction(stoneNoMed, 'hospital_wing');
    collect(hospNoMed.result.summary, ...hospNoMed.result.missingPrerequisiteLabels);
    check(
      !hospNoMed.result.ok &&
        hospNoMed.result.rolledBack &&
        hospNoMed.result.reasonCode === 'missing_prerequisites' &&
        hospNoMed.result.missingPrerequisiteLabels.includes('Field Medicine') &&
        hospNoMed.state.resources.steel === 500,
      'Hospital Wing rejected cleanly without Field Medicine tech (zero debit)'
    );

    // Resource shortfall atomic rollback (1 Component short for Hospital Wing)
    const stoneShortComp = createMultiEraArchitectureState({
      day: 22,
      currentMaterialTier: 'stone',
      resources: { wood: 100, stone: 100, steel: 300, component: 5, silver: 500 },
      unlockedTech: ['stonecutting', 'electricity', 'medicine_craft'],
    });
    const hospShort = commissionWingConstruction(stoneShortComp, 'hospital_wing');
    collect(hospShort.result.summary);
    check(
      !hospShort.result.ok &&
        hospShort.result.rolledBack &&
        hospShort.result.reasonCode === 'insufficient_resources' &&
        hospShort.result.shortfall.component === 1 &&
        hospShort.result.debited.steel === 0 &&
        hospShort.state.resources.steel === 300 &&
        hospShort.state.resources.component === 5 &&
        hospShort.state.wings.hospital_wing.status === 'not_started',
      'Hospital Wing rolls back atomically when short by 1 Component (zero debit, status unchanged)'
    );

    // Commission all 5 wings on an ascended Crystal-Alloy colony & verify multi-step + power pause + exact bonuses!
    let wingState = createMultiEraArchitectureState({
      seed: 6802,
      day: 180,
      biome: 'temperate',
      currentMaterialTier: 'crystal_alloy',
      upgradedTileCount: 48,
      totalRoomCount: 10,
      insulatedRoomCount: 10,
      resources: { wood: 800, stone: 1500, steel: 4000, component: 250, silver: 9000 },
      unlockedTech: [
        'stonecutting',
        'sacred_doctrines',
        'grand_architecture',
        'electricity',
        'metallurgy',
        'medicine_craft',
        'biotech_gestation',
        'transport_pods',
        'starship',
        'xeno_decoding',
        'zero_point',
      ],
      bossChips: { signal_chip: 2, nano_structuring_chip: 1 },
    });

    // Commission Hospital Wing
    const commHosp = commissionWingConstruction(wingState, 'hospital_wing');
    collect(commHosp.result.summary);
    check(
      commHosp.result.ok &&
        commHosp.state.wings.hospital_wing.status === 'under_construction' &&
        commHosp.state.wings.hospital_wing.stepsCompleted === 0 &&
        commHosp.state.activeBonuses.immunityGainBonusPct === 0 &&
        commHosp.state.activeBonuses.surgeryQualityBonusPct === 0 &&
        commHosp.state.resources.steel ===
          wingState.resources.steel - CIVILIZATION_WING_CATALOG.hospital_wing.cost.steel,
      'Hospital Wing deducts exact cost on commission with 0 premature bonuses (zero freebies)'
    );
    wingState = commHosp.state;

    // Duplicate commission while under construction must roll back!
    const dupHosp = commissionWingConstruction(wingState, 'hospital_wing');
    collect(dupHosp.result.summary);
    check(
      !dupHosp.result.ok &&
        dupHosp.result.rolledBack &&
        dupHosp.result.reasonCode === 'already_under_construction' &&
        dupHosp.state.resources.steel === wingState.resources.steel,
      'Duplicate commissioning of an in-progress wing rolls back with zero debit'
    );

    // Unpowered day pauses powered Hospital Wing cleanly (0 progress!)
    const pausedStep = stepMultiEraArchitectureDaily(wingState, { days: 2, powered: false });
    collect(pausedStep.result.summary);
    check(
      pausedStep.result.pausedWingIds.includes('hospital_wing') &&
        pausedStep.state.wings.hospital_wing.stepsCompleted === 0 &&
        pausedStep.state.wings.hospital_wing.status === 'under_construction',
      'Unpowered colony pauses Hospital Wing construction with zero progress'
    );
    wingState = pausedStep.state;

    // Powered progression: 2 steps -> still under construction, 0 bonus; +2 steps -> operational, +15%!
    const halfHosp = stepMultiEraArchitectureDaily(wingState, { days: 2, powered: true });
    check(
      halfHosp.state.wings.hospital_wing.stepsCompleted === 2 &&
        halfHosp.state.wings.hospital_wing.status === 'under_construction' &&
        halfHosp.state.activeBonuses.immunityGainBonusPct === 0,
      'Half-built Hospital Wing (2/4 steps) grants zero premature bonuses'
    );
    const doneHosp = stepMultiEraArchitectureDaily(halfHosp.state, { days: 2, powered: true });
    collect(doneHosp.result.summary);
    check(
      doneHosp.result.completedWingIds.includes('hospital_wing') &&
        doneHosp.state.wings.hospital_wing.status === 'operational' &&
        doneHosp.state.wings.hospital_wing.completedCount === 1 &&
        doneHosp.state.activeBonuses.immunityGainBonusPct === 15 &&
        doneHosp.state.activeBonuses.surgeryQualityBonusPct === 15,
      'Completed Hospital Wing activates exact +15% immunity gain and +15% surgery quality'
    );
    wingState = doneHosp.state;

    // Commission and complete remaining 4 specialized wings
    const remainingWings: CivilizationWingId[] = [
      'throne_sanctuary',
      'academy_university',
      'biotech_gene_lab',
      'orbital_spaceport',
    ];
    for (const wId of remainingWings) {
      const beforeRes = { ...wingState.resources };
      const comm = commissionWingConstruction(wingState, wId);
      collect(comm.result.summary);
      const spec = CIVILIZATION_WING_CATALOG[wId];
      check(
        comm.result.ok &&
          comm.state.resources.wood === beforeRes.wood - spec.cost.wood &&
          comm.state.resources.stone === beforeRes.stone - spec.cost.stone &&
          comm.state.resources.steel === beforeRes.steel - spec.cost.steel &&
          comm.state.resources.component === beforeRes.component - spec.cost.component &&
          comm.state.resources.silver === beforeRes.silver - spec.cost.silver,
        `Commissioning ${spec.label} deducts exact 5-resource cost atomically`
      );
      const stepped = stepMultiEraArchitectureDaily(comm.state, {
        days: spec.constructionSteps,
        powered: true,
      });
      collect(stepped.result.summary);
      check(
        stepped.result.completedWingIds.includes(wId) &&
          stepped.state.wings[wId].status === 'operational' &&
          stepped.state.wings[wId].completedCount === 1,
        `${spec.label} finishes after ${spec.constructionSteps} construction steps`
      );
      wingState = stepped.state;
    }

    // Verify ALL 5 wing bonuses active simultaneously!
    check(
      wingState.activeBonuses.immunityGainBonusPct === 15 &&
        wingState.activeBonuses.surgeryQualityBonusPct === 15 &&
        wingState.activeBonuses.majestyBonusPct === 18 &&
        wingState.activeBonuses.ritualQualityBonusPct === 18 &&
        wingState.activeBonuses.childSchoolingSpeedBonusPct === 22 &&
        wingState.activeBonuses.researchSpeedBonusPct === 22 &&
        wingState.activeBonuses.mechGestationEfficiencyBonusPct === 15 &&
        wingState.activeBonuses.geneExtractionEfficiencyBonusPct === 15 &&
        wingState.activeBonuses.pollutionContainmentBonusPct === 15 &&
        wingState.activeBonuses.launchPrepReductionPct === 15 &&
        wingState.activeBonuses.interWorldReadinessBonusPct === 15 &&
        wingState.counters.wingsCompleted === 5,
      'All 5 operational megastructure wings grant exact simultaneous civilization bonuses'
    );

    // Wing cap enforcement (MAX_COPIES_PER_CIVILIZATION_WING = 3)
    let capState = wingState;
    for (let copy = 2; copy <= MAX_COPIES_PER_CIVILIZATION_WING; copy += 1) {
      const c = commissionWingConstruction(capState, 'hospital_wing');
      check(c.result.ok, `Hospital Wing expansion #${copy} succeeds within cap ${MAX_COPIES_PER_CIVILIZATION_WING}`);
      capState = stepMultiEraArchitectureDaily(c.state, { days: 4, powered: true }).state;
    }
    const overCap = commissionWingConstruction(capState, 'hospital_wing');
    collect(overCap.result.summary);
    check(
      !overCap.result.ok &&
        overCap.result.rolledBack &&
        overCap.result.reasonCode === 'wing_cap_reached' &&
        capState.wings.hospital_wing.completedCount === MAX_COPIES_PER_CIVILIZATION_WING,
      `4th Hospital Wing rejected with wing_cap_reached and full atomic rollback (cap=${MAX_COPIES_PER_CIVILIZATION_WING})`
    );

    // =========================================================================
    // 5. Biome-Aware Day 1 -> 300+ Zero-Stall City Evolution Planner
    // =========================================================================
    // 5A. Tundra uninsulated room detection + atomic thermal retrofit + rollback
    const tundraCold = createMultiEraArchitectureState({
      day: 6,
      biome: 'tundra',
      totalRoomCount: 4,
      insulatedRoomCount: 1,
      resources: { wood: 10, stone: 10, steel: 10, silver: 10 },
      unlockedTech: ['stonecutting'],
    });
    const tundraPlan = evaluateMultiEraCityEvolutionPlan(tundraCold, { ambientTempC: -22 });
    collect(
      tundraPlan.actionLabel,
      tundraPlan.rationale,
      tundraPlan.thermalAlert,
      tundraPlan.stallReason,
      tundraPlan.nextMilestoneLabel
    );
    check(
      tundraPlan.biome === 'tundra' &&
        tundraPlan.actionKind === 'insulate_biome_rooms' &&
        tundraPlan.targetRoomCount === 3 &&
        Boolean(tundraPlan.thermalAlert && tundraPlan.thermalAlert.includes('Tundra')) &&
        tundraPlan.stallDetected &&
        !tundraPlan.canExecuteNow &&
        tundraPlan.shortfall.wood > 0,
      'Tundra planner detects 3 uninsulated rooms at -22 C, flags thermal alert, and prioritizes thermal insulation'
    );

    // Shortfall rollback on tundra insulation
    const tundraInsulFail = retrofitBiomeThermalInsulation(tundraCold, { roomCount: 3 });
    collect(tundraInsulFail.result.summary);
    check(
      !tundraInsulFail.result.ok &&
        tundraInsulFail.result.rolledBack &&
        tundraInsulFail.result.reasonCode === 'insufficient_resources' &&
        tundraInsulFail.state.resources.wood === 10 &&
        tundraInsulFail.state.insulatedRoomCount === 1,
      'Tundra insulation retrofit rolls back cleanly on wood shortfall'
    );

    // Succeeding tundra insulation clears thermal exposure
    const tundraFunded = createMultiEraArchitectureState({
      day: 6,
      biome: 'tundra',
      totalRoomCount: 4,
      insulatedRoomCount: 1,
      resources: { wood: 100, stone: 200, steel: 40, silver: 100 },
      unlockedTech: ['stonecutting'],
    });
    const tundraInsulOk = retrofitBiomeThermalInsulation(tundraFunded, { roomCount: 3 });
    collect(tundraInsulOk.result.summary);
    const tundraAfterInsul = evaluateMultiEraCityEvolutionPlan(tundraInsulOk.state);
    collect(tundraAfterInsul.actionLabel, tundraAfterInsul.rationale);
    check(
      tundraInsulOk.result.ok &&
        tundraInsulOk.state.insulatedRoomCount === 4 &&
        tundraInsulOk.result.debited.wood === 36 &&
        tundraInsulOk.result.debited.stone === 18 &&
        tundraAfterInsul.thermalAlert === null &&
        tundraAfterInsul.actionKind === 'upgrade_material_tier' &&
        tundraAfterInsul.targetMaterialTier === 'stone',
      'After Tundra rooms are insulated, thermal alert clears and planner advances to Masonry Keep'
    );

    // 5B. Desert uninsulated room detection (zero wood cost sun-shields!)
    const desertHot = createMultiEraArchitectureState({
      day: 7,
      biome: 'desert',
      totalRoomCount: 3,
      insulatedRoomCount: 0,
      resources: { wood: 0, stone: 200, steel: 60, silver: 100 },
      unlockedTech: ['stonecutting'],
    });
    const desertPlan = evaluateMultiEraCityEvolutionPlan(desertHot, { ambientTempC: 46 });
    collect(
      desertPlan.actionLabel,
      desertPlan.rationale,
      desertPlan.thermalAlert,
      desertPlan.stallReason
    );
    check(
      desertPlan.biome === 'desert' &&
        desertPlan.actionKind === 'insulate_biome_rooms' &&
        desertPlan.cost.wood === 0 &&
        desertPlan.cost.stone === 36 &&
        desertPlan.cost.steel === 12 &&
        desertPlan.canExecuteNow &&
        Boolean(desertPlan.thermalAlert && desertPlan.thermalAlert.includes('Desert')),
      'Desert planner uses 0 scarce timber for stone sun-shields & passive cooling insulation'
    );
    const desertInsulOk = retrofitBiomeThermalInsulation(desertHot);
    collect(desertInsulOk.result.summary);
    check(
      desertInsulOk.result.ok &&
        desertInsulOk.result.debited.wood === 0 &&
        desertInsulOk.state.insulatedRoomCount === 3,
      'Desert insulation succeeds atomically with 0 wood spent'
    );

    // 5C. Explicit Stall Detection & Power Grid Expansion Recovery
    const stalledWoodDay22 = createMultiEraArchitectureState({
      day: 22,
      biome: 'temperate',
      currentMaterialTier: 'wood',
      resources: { wood: 100, stone: 200, silver: 100 },
      unlockedTech: ['stonecutting'],
    });
    const stallPlanWood = evaluateMultiEraCityEvolutionPlan(stalledWoodDay22);
    collect(stallPlanWood.stallReason, stallPlanWood.actionLabel, stallPlanWood.rationale);
    check(
      stallPlanWood.stallDetected &&
        Boolean(stallPlanWood.stallReason) &&
        stallPlanWood.actionKind === 'upgrade_material_tier' &&
        stallPlanWood.targetMaterialTier === 'stone',
      'Planner detects Day 22 Wood stall and emits concrete Masonry Keep upgrade blueprint'
    );

    const powerBlockedWingState = createMultiEraArchitectureState({
      day: 30,
      biome: 'temperate',
      currentMaterialTier: 'stone',
      resources: { wood: 300, stone: 300, steel: 500, component: 30, silver: 1000 },
      unlockedTech: ['stonecutting', 'electricity', 'medicine_craft'],
    });
    const startedHosp = commissionWingConstruction(powerBlockedWingState, 'hospital_wing').state;
    const powerPlan = evaluateMultiEraCityEvolutionPlan(startedHosp, { powerSurplusW: 80 });
    collect(powerPlan.actionLabel, powerPlan.rationale);
    check(
      powerPlan.actionKind === 'expand_power_grid' &&
        powerPlan.cost.steel === 25 &&
        powerPlan.cost.component === 1 &&
        powerPlan.cost.silver === 20,
      'Planner detects power deficit for active wing and outputs real-cost Expand Grid Power action'
    );

    // 5D. Full Day 1 -> Day 320 Autonomous Zero-Stall Simulation across ALL 3 Biomes!
    const runFull320DayEvolution = (biome: MultiEraBiome): {
      finalState: MultiEraArchitectureState;
      visitedTiers: Set<MultiEraMaterialTierId>;
      checkpointsChecked: number;
    } => {
      let st = createMultiEraArchitectureState({
        seed: 6800 + MULTI_ERA_BIOMES.indexOf(biome),
        day: 1,
        biome,
        upgradedTileCount: 16,
        totalRoomCount: 4,
        insulatedRoomCount: 0,
        resources: { wood: 300, stone: 600, steel: 800, component: 40, silver: 1200 },
        unlockedTech: [],
        bossChips: { signal_chip: 0, nano_structuring_chip: 0 },
      });

      const visitedTiers = new Set<MultiEraMaterialTierId>([st.currentMaterialTier]);
      const milestones = [1, 8, 16, 26, 38, 55, 82, 112, 145, 180, 220, 260, 305, 320];
      let checkpointsChecked = 0;

      for (const targetDay of milestones) {
        if (targetDay > st.day) {
          st = stepMultiEraArchitectureDaily(st, {
            days: targetDay - st.day,
            powered: true,
          }).state;
        }

        // Authentic progressive colony income & tech unlocks by era
        st = {
          ...st,
          resources: {
            wood: st.resources.wood + 200,
            stone: st.resources.stone + 300,
            steel: st.resources.steel + 600,
            component: st.resources.component + 35,
            silver: st.resources.silver + 1400,
          },
          unlockedTech: Array.from(
            new Set([
              ...st.unlockedTech,
              ...(targetDay >= 8 ? ['stonecutting'] : []),
              ...(targetDay >= 16 ? ['electricity', 'medicine_craft'] : []),
              ...(targetDay >= 26 ? ['sacred_doctrines'] : []),
              ...(targetDay >= 32 ? ['metallurgy'] : []),
              ...(targetDay >= 45 ? ['grand_architecture'] : []),
              ...(targetDay >= 75 ? ['biotech_gestation'] : []),
              ...(targetDay >= 100 ? ['xeno_decoding'] : []),
              ...(targetDay >= 135 ? ['transport_pods', 'starship'] : []),
              ...(targetDay >= 170 ? ['zero_point'] : []),
            ])
          ).sort(),
          bossChips:
            targetDay >= 170
              ? { signal_chip: 1, nano_structuring_chip: 1 }
              : st.bossChips,
        };

        // Execute up to 3 autonomous planner actions per era checkpoint
        for (let step = 0; step < 3; step += 1) {
          const plan = evaluateMultiEraCityEvolutionPlan(st, { powerSurplusW: 1200 });
          collect(
            plan.actionLabel,
            plan.rationale,
            plan.nextMilestoneLabel,
            plan.thermalAlert,
            plan.stallReason,
            ...plan.requiredPrerequisiteLabels
          );
          check(
            Boolean(plan.actionLabel) && Boolean(plan.rationale),
            `[${biome} Day ${targetDay}] Planner never stalls and outputs concrete action (${plan.actionLabel})`
          );

          if (plan.actionKind === 'insulate_biome_rooms' && plan.canExecuteNow) {
            const ins = retrofitBiomeThermalInsulation(st, { roomCount: plan.targetRoomCount });
            if (ins.result.ok) st = ins.state;
          } else if (
            plan.actionKind === 'upgrade_material_tier' &&
            plan.targetMaterialTier &&
            plan.canExecuteNow
          ) {
            const up = upgradeColonyArchitecturalTier(st, plan.targetMaterialTier, {
              tileCount: plan.targetTileCount ?? 16,
            });
            if (up.result.ok) {
              st = up.state;
              visitedTiers.add(st.currentMaterialTier);
            }
          } else if (
            plan.actionKind === 'commission_wing' &&
            plan.targetWingId &&
            plan.canExecuteNow
          ) {
            const cw = commissionWingConstruction(st, plan.targetWingId);
            if (cw.result.ok) {
              st = cw.state;
            }
          } else {
            break;
          }
        }
        checkpointsChecked += 1;
      }

      // Final 10-day completion step so any late commissioned wing finishes
      st = stepMultiEraArchitectureDaily(st, { days: 10, powered: true }).state;
      return { finalState: st, visitedTiers, checkpointsChecked };
    };

    const biomeResults: Record<MultiEraBiome, MultiEraArchitectureState> = {} as Record<
      MultiEraBiome,
      MultiEraArchitectureState
    >;
    for (const biome of MULTI_ERA_BIOMES) {
      const sim = runFull320DayEvolution(biome);
      biomeResults[biome] = sim.finalState;
      check(
        sim.visitedTiers.size === 5 &&
          sim.finalState.currentMaterialTier === 'crystal_alloy',
        `[${biome}] Day 1->320 autonomous planner evolves sequentially through all 5 tiers to Photonic Crystal-Alloy Bastion`
      );
      check(
        CIVILIZATION_WING_IDS.every((wId) => sim.finalState.wings[wId].completedCount >= 1),
        `[${biome}] Day 1->320 autonomous planner builds all 5 specialized civilization megastructure wings`
      );
      if (MULTI_ERA_BIOME_PROFILES[biome].requiresThermalInsulation) {
        check(
          sim.finalState.insulatedRoomCount === sim.finalState.totalRoomCount,
          `[${biome}] Harsh biome colony insulates 100% of rooms automatically`
        );
      }
      const day330Plan = evaluateMultiEraCityEvolutionPlan(sim.finalState, {
        day: 330,
        powerSurplusW: 1500,
      });
      collect(day330Plan.actionLabel, day330Plan.rationale, day330Plan.nextMilestoneLabel);
      check(
        day330Plan.day === 330 &&
          (day330Plan.actionKind === 'expand_citadel_district' ||
            day330Plan.actionKind === 'commission_wing') &&
          day330Plan.costSilverEquivalent > 0,
        `[${biome}] Day 330 late-game planner continues zero-stall real-cost district expansion`
      );

      const digest = getMultiEraArchitectureDigest(sim.finalState, { day: 330 });
      collect(
        digest.headline,
        digest.summary,
        digest.nextActionLabel,
        digest.nextActionRationale,
        ...digest.alerts,
        ...digest.chronicleLines
      );
      check(
        digest.tierRank === 5 &&
          digest.completedWingTypesCount === 5 &&
          digest.totalWingsCompleted >= 5 &&
          digest.headline.includes('Photonic Crystal-Alloy Bastion'),
        `[${biome}] Digest accurately summarizes Tier 5/5 with all 5 megastructure wing types operational`
      );
    }

    // =========================================================================
    // 6. Lossless Rich (<= 2,000 B) & Compact (<= 850 B) Save Serialization
    // =========================================================================
    // Create a rich realistic Day 305 state with partial wing progress + fractional silver invested
    let saveState = biomeResults.tundra;
    const partialWingStart = commissionWingConstruction(saveState, 'orbital_spaceport');
    if (partialWingStart.result.ok) {
      saveState = stepMultiEraArchitectureDaily(partialWingStart.state, {
        days: 3,
        builderWorkSpeed: 1.25,
        powered: true,
      }).state;
    }
    saveState = {
      ...saveState,
      day: 305,
      lastPlannedActionKind: 'expand_citadel_district',
      unlockedTech: [...saveState.unlockedTech, 'custom_photonic_spire'].sort(),
    };

    const richJson = serializeMultiEraArchitectureForSave(saveState, 'rich');
    const compactJson = serializeMultiEraArchitectureForSave(saveState, 'compact');
    const compactOptJson = serializeMultiEraArchitectureForSave(saveState, { compact: true });
    richBytesObserved = getMultiEraArchitectureSaveBytes(saveState, 'rich');
    compactBytesObserved = getMultiEraArchitectureSaveBytes(saveState, 'compact');

    check(
      compactJson === compactOptJson,
      'Compact save option string and object flags produce byte-identical JSON'
    );
    check(
      richBytesObserved <= MULTI_ERA_RICH_SAVE_MAX_BYTES,
      `Rich save payload strictly <= ${MULTI_ERA_RICH_SAVE_MAX_BYTES} B (got ${richBytesObserved} B)`
    );
    check(
      compactBytesObserved <= MULTI_ERA_COMPACT_SAVE_MAX_BYTES,
      `Compact save payload strictly <= ${MULTI_ERA_COMPACT_SAVE_MAX_BYTES} B (got ${compactBytesObserved} B)`
    );

    const restoredRich = deserializeMultiEraArchitectureFromSave(richJson);
    const restoredCompact = deserializeMultiEraArchitectureFromSave(compactJson);

    check(
      JSON.stringify(restoredRich) === JSON.stringify(saveState),
      'Rich save round-trip is 100% lossless across every single field, wing, bonus, counter, and chronicle entry'
    );
    check(
      restoredCompact.seed === saveState.seed &&
        restoredCompact.day === saveState.day &&
        restoredCompact.biome === saveState.biome &&
        restoredCompact.currentMaterialTier === saveState.currentMaterialTier &&
        restoredCompact.upgradedTileCount === saveState.upgradedTileCount &&
        restoredCompact.insulatedRoomCount === saveState.insulatedRoomCount &&
        restoredCompact.totalRoomCount === saveState.totalRoomCount &&
        restoredCompact.lastActionDay === saveState.lastActionDay &&
        restoredCompact.lastPlannedActionKind === saveState.lastPlannedActionKind &&
        JSON.stringify(restoredCompact.resources) === JSON.stringify(saveState.resources) &&
        JSON.stringify(restoredCompact.bossChips) === JSON.stringify(saveState.bossChips) &&
        JSON.stringify(restoredCompact.unlockedTech) === JSON.stringify(saveState.unlockedTech) &&
        JSON.stringify(restoredCompact.wings) === JSON.stringify(saveState.wings) &&
        JSON.stringify(restoredCompact.activeBonuses) === JSON.stringify(saveState.activeBonuses) &&
        JSON.stringify(restoredCompact.counters) === JSON.stringify(saveState.counters),
      'Compact save round-trip losslessly restores seed, day, biome, tier, rooms, resources, chips, tech, wings (including fractional progress), bonuses, and counters'
    );

    // Extreme stress payload with max-length chronicle lines & 12 custom tech strings
    const stressState: MultiEraArchitectureState = {
      ...saveState,
      unlockedTech: [
        ...saveState.unlockedTech,
        'extra_tech_alpha_01',
        'extra_tech_beta_02',
        'extra_tech_gamma_03',
        'extra_tech_delta_04',
        'extra_tech_epsilon_05',
        'extra_tech_zeta_06',
        'extra_tech_eta_07',
        'extra_tech_theta_08',
        'extra_tech_iota_09',
        'extra_tech_kappa_10',
      ],
      chronicle: Array.from({ length: 8 }, (_, idx) => ({
        day: 290 + idx,
        text: `Expanded Photonic Crystal-Alloy Bastion sector ${idx + 1} with reinforced shields and orbital docks for resilient frontier living.`,
      })),
    };
    const stressRichJson = serializeMultiEraArchitectureForSave(stressState, 'rich');
    const stressCompactJson = serializeMultiEraArchitectureForSave(stressState, 'compact');
    stressRichBytes = getMultiEraArchitectureSaveBytes(stressState, 'rich');
    stressCompactBytes = getMultiEraArchitectureSaveBytes(stressState, 'compact');

    check(
      stressRichBytes <= MULTI_ERA_RICH_SAVE_MAX_BYTES,
      `Stress rich save strictly <= ${MULTI_ERA_RICH_SAVE_MAX_BYTES} B (got ${stressRichBytes} B)`
    );
    check(
      stressCompactBytes <= MULTI_ERA_COMPACT_SAVE_MAX_BYTES,
      `Stress compact save strictly <= ${MULTI_ERA_COMPACT_SAVE_MAX_BYTES} B (got ${stressCompactBytes} B)`
    );
    const restoredStressCompact = deserializeMultiEraArchitectureFromSave(stressCompactJson);
    const restoredStressRich = deserializeMultiEraArchitectureFromSave(stressRichJson);
    check(
      restoredStressCompact.currentMaterialTier === 'crystal_alloy' &&
        restoredStressCompact.day === 305 &&
        restoredStressCompact.counters.wingsCompleted === stressState.counters.wingsCompleted &&
        restoredStressRich.currentMaterialTier === 'crystal_alloy' &&
        restoredStressRich.chronicle.length === 8,
      'Stress rich & compact payloads deserialize cleanly without corrupting simulation state'
    );

    // Corrupted JSON resilience
    const corruptFallback = deserializeMultiEraArchitectureFromSave('{broken-json-payload');
    const nullFallback = deserializeMultiEraArchitectureFromSave(null);
    check(
      corruptFallback.currentMaterialTier === 'wood' &&
        corruptFallback.day === 1 &&
        nullFallback.currentMaterialTier === 'wood',
      'Corrupted or null save payloads safely fall back to initial MultiEraArchitectureState'
    );

    // =========================================================================
    // 7. Deterministic Repeatability, Plain-English Audit & Static Purity Audit
    // =========================================================================
    const run1 = runFull320DayEvolution('desert');
    const run2 = runFull320DayEvolution('desert');
    check(
      serializeMultiEraArchitectureForSave(run1.finalState, 'rich') ===
        serializeMultiEraArchitectureForSave(run2.finalState, 'rich') &&
        serializeMultiEraArchitectureForSave(run1.finalState, 'compact') ===
          serializeMultiEraArchitectureForSave(run2.finalState, 'compact') &&
        JSON.stringify(getMultiEraArchitectureDigest(run1.finalState)) ===
          JSON.stringify(getMultiEraArchitectureDigest(run2.finalState)),
      '100% deterministic repeatability: identical Day 1->320 runs produce byte-identical saves and digests'
    );

    // Collect every static catalog string for 0 raw snake_case verification
    for (const tierId of MULTI_ERA_MATERIAL_TIER_ORDER) {
      const spec = MULTI_ERA_MATERIAL_TIERS[tierId];
      collect(
        spec.eraLabel,
        spec.label,
        spec.subtitle,
        spec.description,
        ...spec.requiredTechLabels,
        ...spec.traitLabels
      );
    }
    for (const wingId of CIVILIZATION_WING_IDS) {
      const spec = CIVILIZATION_WING_CATALOG[wingId];
      collect(
        spec.label,
        spec.shortLabel,
        spec.categoryLabel,
        spec.bonusSummary,
        spec.description,
        ...spec.keyFixtures,
        ...spec.requiredTechLabels
      );
    }
    for (const biome of MULTI_ERA_BIOMES) {
      const profile = MULTI_ERA_BIOME_PROFILES[biome];
      collect(
        profile.label,
        profile.insulationActionLabel,
        profile.insulationRationaleTemplate
      );
    }

    const sanitizedSample = formatArchitecturalPlainEnglishLabel('nano_structuring_chip');
    check(
      sanitizedSample === 'Nano Structuring Chip' && !SNAKE_CASE_REGEX.test(sanitizedSample),
      `formatArchitecturalPlainEnglishLabel maps snake_case to plain English (got "${sanitizedSample}")`
    );

    const snakeCaseLeaks = userFacingStrings.filter((str) => SNAKE_CASE_REGEX.test(str));
    check(
      snakeCaseLeaks.length === 0,
      `0 raw snake_case leaks allowed in all ${userFacingStrings.length} user-facing strings (leaked: ${snakeCaseLeaks.slice(0, 4).join(' | ')})`
    );

    // Static purity audit on src/game/systems/architecturalEvolution.ts
    const srcPath = path.resolve(
      process.cwd(),
      'src/game/systems/architecturalEvolution.ts'
    );
    const srcText = fs.readFileSync(srcPath, 'utf8');
    const forbiddenRngToken = ['Math', 'random'].join('.');
    const forbiddenBridgeToken = ['liveRuntime', 'Bridge'].join('');
    check(
      !srcText.includes(forbiddenRngToken),
      'Static audit: 0 Math.random() occurrences in src/game/systems/architecturalEvolution.ts'
    );
    check(
      !srcText.includes(forbiddenBridgeToken),
      'Static audit: 0 liveRuntimeBridge imports in architecturalEvolution.ts'
    );
    check(
      !srcText.includes("from 'react'") && !srcText.includes('from "react"'),
      'Static audit: 0 React/UI imports in architecturalEvolution.ts'
    );
  } finally {
    Math.random = originalRandom;
  }

  const passed = failures.length === 0;
  const summary = passed
    ? `${assertions} assertions passed (5 tiers Wood->Stone->Steel->Bio-Alloy->Crystal-Alloy + sequential rules & Alien/Chip gates, mathematical zero-arbitrage <70% across 5 tiers & 5 wings, all 5 specialized wings + atomic rollback + completion bonuses, Day 1->330 biome-aware zero-stall planner across temperate/tundra/desert, rich save ${richBytesObserved}B/stress ${stressRichBytes}B <= 2000B, compact save ${compactBytesObserved}B/stress ${stressCompactBytes}B <= 850B lossless round-trip, 100% deterministic, 0 Math.random, 0 raw snake_case)`
    : `${failures.length}/${assertions} assertions failed: ${failures.slice(0, 6).join(' | ')}`;

  return { passed, assertions, summary };
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(
    process.argv[1] && process.argv[1].includes('wave68MultiEraArchitecturalEvolution')
  );

if (isDirectRun) {
  const res = runWave68MultiEraArchitecturalEvolutionTests();
  console.log(
    `${res.passed ? 'PASS' : 'FAIL'} [wave68MultiEraArchitecturalEvolution]: ${res.summary}`
  );
  if (!res.passed) {
    process.exit(1);
  }
}
