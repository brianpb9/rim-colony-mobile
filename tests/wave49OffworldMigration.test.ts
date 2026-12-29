import fs from 'node:fs';
import path from 'node:path';
import {
  DAUGHTER_COLONY_CATALOG,
  DAUGHTER_COLONY_SPECIALIZATIONS,
  DEFAULT_HOME_PLANET_NAME,
  EXOPLANET_CATALOG,
  EXOPLANET_IDS,
  MAX_ACTIVE_DAUGHTER_COLONIES,
  MAX_CARRYOVER_ANDROIDS,
  MAX_CARRYOVER_BLUEPRINTS,
  MAX_CARRYOVER_BOOKS,
  MAX_CARRYOVER_FOUNDERS,
  MAX_DAUGHTER_COLONY_TIER,
  MIN_DAUGHTER_COLONY_FOUND_DAY,
  OFFWORLD_MIGRATION_MAX_SAVE_BYTES,
  OFFWORLD_RESOURCE_KEYS,
  buildOffworldMigrationAiMindDigest,
  computeDaughterColonyTributeValue,
  computeProactiveReinforceCost,
  computeSupplySilverValue,
  createColonySupplyPool,
  createOffworldMigrationState,
  deserializeOffworldMigration,
  evaluateOffworldLaunchReadiness,
  executeOffworldPlanetMigration,
  formatOffworldChronicleDigest,
  formatPlainAlienBlueprintName,
  foundDaughterColony,
  getOffworldMigrationSaveBytes,
  getOffworldMigrationSummary,
  reinforceDaughterColonyDefense,
  serializeOffworldMigration,
  stepOffworldMigrationDaily,
  upgradeDaughterColony,
  type AlienTechLaunchContext,
  type ColonySupplyPool,
  type ModularStarshipStatus,
  type OffworldLaunchManifest,
} from '../src/game/systems/offworldMigration';

const SNAKE_CASE_REGEX = /\b[a-z][a-z0-9]*_[a-z0-9_]+\b/;

function makeRichSupplies(): Required<ColonySupplyPool> {
  return createColonySupplyPool({
    wood: 10000,
    steel: 10000,
    stone: 5000,
    raw_food: 5000,
    meal: 3000,
    cloth: 1000,
    silver: 20000,
    component: 400,
    chemfuel: 3000,
  });
}

function makeCompleteStarship(caskets = 4): ModularStarshipStatus {
  return {
    hasReactor: true,
    connectedBeams: 2,
    requiredBeams: 2,
    connectedEngines: 2,
    requiredEngines: 2,
    connectedAiCores: 1,
    requiredAiCores: 1,
    connectedCaskets: caskets,
    requiredCaskets: 1,
    hullComplete: true,
  };
}

function makeBaseManifest(blueprints: string[] = []): OffworldLaunchManifest {
  return {
    founders: [
      { id: 'p-elena', name: 'Elena Vance', dynastyRole: 'Matriarch', generation: 2, specialty: 'Research' },
      { id: 'p-marcus', name: 'Marcus Hale', dynastyRole: 'Marshal', generation: 2, specialty: 'Defense' },
    ],
    androids: [
      { id: 'a-vega', name: 'Vega-7', chassisTier: 'Xeno-Android' },
    ],
    knowledgeBooks: [
      { id: 'bk-1', title: 'Treatise of Iron Citadels', doctrineId: 'fortification' },
      { id: 'bk-2', title: 'Agrarian Hydrology Codex', doctrineId: 'agriculture' },
    ],
    decodedAlienBlueprints: blueprints,
  };
}

function supplySnapshot(pool: Readonly<ColonySupplyPool>): string {
  return JSON.stringify(
    OFFWORLD_RESOURCE_KEYS.map((k) => [k, Math.floor(pool[k] ?? 0)])
  );
}

export function runWave49OffworldMigrationTests(): {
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

  const originalMathRandom = Math.random;
  Math.random = () => {
    throw new Error('Non-seeded RNG call detected during Wave 49 Offworld Migration tests!');
  };

  try {
    // =========================================================================
    // 1. Catalog Integrity & Zero-Arbitrage Economics
    // =========================================================================
    check(
      DAUGHTER_COLONY_SPECIALIZATIONS.length === 3,
      'Exactly 3 Daughter Colony specializations are defined'
    );
    check(
      EXOPLANET_IDS.length === 4,
      'Exactly 4 chartable Exoplanet destinations are defined'
    );
    check(
      DAUGHTER_COLONY_CATALOG.mining_outpost.name === 'Deep-Vein Mining Outpost' &&
        DAUGHTER_COLONY_CATALOG.mining_outpost.tributeIntervalDays === 4,
      'Deep-Vein Mining Outpost has exact 4-day tribute cadence'
    );
    check(
      DAUGHTER_COLONY_CATALOG.agrarian_breadbasket.name === 'River-Valley Breadbasket' &&
        DAUGHTER_COLONY_CATALOG.agrarian_breadbasket.tributeIntervalDays === 4,
      'River-Valley Breadbasket has exact 4-day tribute cadence'
    );
    check(
      DAUGHTER_COLONY_CATALOG.xeno_research_citadel.name === 'Xeno-Research Outpost' &&
        DAUGHTER_COLONY_CATALOG.xeno_research_citadel.tributeIntervalDays === 5,
      'Xeno-Research Outpost has exact 5-day tribute cadence'
    );

    for (const specId of DAUGHTER_COLONY_SPECIALIZATIONS) {
      const spec = DAUGHTER_COLONY_CATALOG[specId];
      check(
        (spec.foundingCost.wood ?? 0) > 0 &&
          (spec.foundingCost.steel ?? 0) > 0 &&
          (spec.foundingCost.meal ?? 0) > 0 &&
          (spec.foundingCost.silver ?? 0) > 0,
        `${spec.name} founding cost requires real Wood, Steel, Meals, and Silver`
      );

      const foundVal = computeSupplySilverValue(spec.foundingCost);
      const t1Val = computeDaughterColonyTributeValue(specId, 1);
      const t2Val = computeDaughterColonyTributeValue(specId, 2);
      const t3Val = computeDaughterColonyTributeValue(specId, 3);
      const up2Val = computeSupplySilverValue(spec.upgradeCosts[2]);
      const up3Val = computeSupplySilverValue(spec.upgradeCosts[3]);

      check(
        t1Val > 0 && t2Val > t1Val && t3Val > t2Val,
        `${spec.name} tribute scales strictly monotonically across Tier 1 -> 2 -> 3`
      );
      check(
        foundVal > t1Val * 6,
        `Zero arbitrage: ${spec.name} founding cost (${foundVal}v) strictly exceeds 6x Tier 1 tribute (${t1Val * 6}v)`
      );
      check(
        up2Val > (t2Val - t1Val) * 6,
        `Zero arbitrage: ${spec.name} Tier 2 upgrade cost (${up2Val}v) strictly exceeds 6x incremental gain`
      );
      check(
        up3Val > (t3Val - t2Val) * 6,
        `Zero arbitrage: ${spec.name} Tier 3 upgrade cost (${up3Val}v) strictly exceeds 6x incremental gain`
      );
      check(
        !SNAKE_CASE_REGEX.test(spec.name) &&
          !SNAKE_CASE_REGEX.test(spec.shortLabel) &&
          !SNAKE_CASE_REGEX.test(spec.summary),
        `${spec.name} catalog copy contains zero snake_case tokens`
      );
    }

    check(
      EXOPLANET_CATALOG.verdant_gaia.name === 'Verdant Gaia-IV' &&
        !EXOPLANET_CATALOG.verdant_gaia.requiresAlienTech &&
        EXOPLANET_CATALOG.verdant_gaia.recommendedBiome === 'temperate' &&
        EXOPLANET_CATALOG.verdant_gaia.worldModifiers.richSoilMultiplier > 1.2 &&
        EXOPLANET_CATALOG.verdant_gaia.worldModifiers.wildlifeDensity > 1.2,
      'Verdant Gaia-IV is lush agrarian paradise with rich soil and wild beasts'
    );
    check(
      EXOPLANET_CATALOG.crystalline_forge.name === 'Crystalline Forge-IX' &&
        !EXOPLANET_CATALOG.crystalline_forge.requiresAlienTech &&
        EXOPLANET_CATALOG.crystalline_forge.recommendedBiome === 'desert' &&
        EXOPLANET_CATALOG.crystalline_forge.worldModifiers.mineralMultiplier > 1.3 &&
        EXOPLANET_CATALOG.crystalline_forge.worldModifiers.geothermalBonus >= 2,
      'Crystalline Forge-IX is volcanic mineral mesa with high minerals and geothermal bonus'
    );
    check(
      EXOPLANET_CATALOG.archon_relic_world.name === 'Archon Prime' &&
        EXOPLANET_CATALOG.archon_relic_world.requiresAlienTech === true &&
        EXOPLANET_CATALOG.archon_relic_world.worldModifiers.alienRuinDensity >= 1.5,
      'Archon Prime is an alien relic world requiring Xeno-Drive Gravship or decoded Alien Tech'
    );
    check(
      EXOPLANET_CATALOG.crimson_frontier.name === 'Crimson Frontier' &&
        !EXOPLANET_CATALOG.crimson_frontier.requiresAlienTech &&
        EXOPLANET_CATALOG.crimson_frontier.recommendedBiome === 'tundra' &&
        EXOPLANET_CATALOG.crimson_frontier.legacyPrestige > EXOPLANET_CATALOG.archon_relic_world.legacyPrestige &&
        EXOPLANET_CATALOG.crimson_frontier.legacyPrestige > EXOPLANET_CATALOG.crystalline_forge.legacyPrestige &&
        EXOPLANET_CATALOG.crimson_frontier.legacyPrestige > EXOPLANET_CATALOG.verdant_gaia.legacyPrestige &&
        EXOPLANET_CATALOG.crimson_frontier.worldModifiers.threatScale >= 1.5,
      'Crimson Frontier is extreme veteran world with strictly highest legacy prestige and threat scale'
    );

    for (const exoId of EXOPLANET_IDS) {
      const exo = EXOPLANET_CATALOG[exoId];
      check(
        exo.launchCost.chemfuel >= 150 && exo.launchCost.meal >= 40,
        `${exo.name} requires substantial real Chemfuel and Meals to launch`
      );
      check(
        !SNAKE_CASE_REGEX.test(exo.name) &&
          !SNAKE_CASE_REGEX.test(exo.tagline) &&
          !SNAKE_CASE_REGEX.test(exo.description),
        `${exo.name} catalog copy contains zero snake_case tokens`
      );
    }

    // =========================================================================
    // 2. Daughter Colony Founding Gates, Atomic Shortfall & Max-3 Cap
    // =========================================================================
    const state = createOffworldMigrationState(4903, 1);
    const supplies = makeRichSupplies();

    check(
      state.worldNumber === 1 &&
        state.currentPlanetName === DEFAULT_HOME_PLANET_NAME &&
        state.daughterColonies.length === 0,
      'Initial offworld migration state starts on World 1 RimFront Prime with 0 daughter colonies'
    );

    const earlyDigest = buildOffworldMigrationAiMindDigest(state);
    const earlyChronicle = formatOffworldChronicleDigest(state);
    check(
      earlyDigest.includes('World 1') && !SNAKE_CASE_REGEX.test(earlyDigest),
      'Initial AI Mind digest is plain English with 0 snake_case'
    );
    check(
      earlyChronicle.includes('Day 12') && !SNAKE_CASE_REGEX.test(earlyChronicle),
      'Initial Chronicle digest is plain English with 0 snake_case'
    );

    // Day 1-11 lock checks
    const beforeDay1 = supplySnapshot(supplies);
    const day1Fail = foundDaughterColony(state, {
      day: 1,
      specialization: 'mining_outpost',
      founders: [{ id: 'c1', name: 'Rowan Drake', isAdult: true }],
      supplies,
    });
    const day11Fail = foundDaughterColony(state, {
      day: MIN_DAUGHTER_COLONY_FOUND_DAY - 1,
      specialization: 'agrarian_breadbasket',
      founders: [{ id: 'c1', name: 'Rowan Drake', isAdult: true }],
      supplies,
    });
    check(!day1Fail.ok && !SNAKE_CASE_REGEX.test(day1Fail.reason), 'Day 1 founding rejected with plain-English reason');
    check(!day11Fail.ok && state.daughterColonies.length === 0, 'Day 11 founding strictly locked before Day 12');
    check(
      supplySnapshot(supplies) === beforeDay1,
      'Day 1-11 founding rejections deduct zero supplies'
    );

    // Adult founder requirement checks
    const childOnlyFail = foundDaughterColony(state, {
      day: 12,
      specialization: 'mining_outpost',
      founders: [{ id: 'kid-1', name: 'Sora', isAdult: false }],
      supplies,
    });
    const emptyFounderFail = foundDaughterColony(state, {
      day: 12,
      specialization: 'mining_outpost',
      founders: [],
      supplies,
    });
    check(!childOnlyFail.ok, 'Child-only founder list is rejected');
    check(!emptyFounderFail.ok && supplySnapshot(supplies) === beforeDay1, 'Empty founder list rejected with zero supplies deducted');

    // Atomic shortfall rejection checks (1 Silver short, 1 Wood short, 1 Meal short)
    const shortSilverPool = createColonySupplyPool({
      wood: 500,
      steel: 500,
      meal: 100,
      silver: DAUGHTER_COLONY_CATALOG.mining_outpost.foundingCost.silver! - 1,
    });
    const beforeShortSilver = supplySnapshot(shortSilverPool);
    const shortSilverRes = foundDaughterColony(state, {
      day: 12,
      specialization: 'mining_outpost',
      founders: [{ id: 'c1', name: 'Rowan Drake', isAdult: true }],
      supplies: shortSilverPool,
    });
    check(
      !shortSilverRes.ok &&
        shortSilverRes.missingSupplies.silver === 1 &&
        supplySnapshot(shortSilverPool) === beforeShortSilver &&
        state.daughterColonies.length === 0,
      'Shortfall by 1 Silver rejects founding atomically with 0 Wood/Steel/Meals/Silver deducted'
    );

    const shortMealPool = createColonySupplyPool({
      wood: 500,
      steel: 500,
      meal: DAUGHTER_COLONY_CATALOG.agrarian_breadbasket.foundingCost.meal! - 1,
      silver: 500,
    });
    const beforeShortMeal = supplySnapshot(shortMealPool);
    const shortMealRes = foundDaughterColony(state, {
      day: 12,
      specialization: 'agrarian_breadbasket',
      founders: [{ id: 'c2', name: 'Tessa Lin', isAdult: true }],
      supplies: shortMealPool,
    });
    check(
      !shortMealRes.ok &&
        shortMealRes.missingSupplies.meal === 1 &&
        supplySnapshot(shortMealPool) === beforeShortMeal,
      'Shortfall by 1 Meal rejects Agrarian founding atomically with 0 supplies deducted'
    );

    // Found Colony 1: Mining Outpost on Day 12
    const woodBefore1 = supplies.wood;
    const steelBefore1 = supplies.steel;
    const mealBefore1 = supplies.meal;
    const silverBefore1 = supplies.silver;
    const f1 = foundDaughterColony(state, {
      day: 12,
      specialization: 'mining_outpost',
      colonyName: 'Ironcrag Hold',
      regionName: 'Granite Escarpment',
      founders: [{ id: 'c1', name: 'Rowan Drake', isAdult: true }],
      supplies,
    });
    const mineCost = DAUGHTER_COLONY_CATALOG.mining_outpost.foundingCost;
    check(
      f1.ok && f1.colony !== null && f1.colony.specialization === 'mining_outpost' && f1.colony.tier === 1,
      'Deep-Vein Mining Outpost founded cleanly on Day 12 at Tier 1'
    );
    check(
      woodBefore1 - supplies.wood === mineCost.wood &&
        steelBefore1 - supplies.steel === mineCost.steel &&
        mealBefore1 - supplies.meal === mineCost.meal &&
        silverBefore1 - supplies.silver === mineCost.silver,
      'Founding Mining Outpost deducts exact Wood, Steel, Meals, and Silver'
    );

    // Duplicate founder rejection
    const beforeDup = supplySnapshot(supplies);
    const dupRes = foundDaughterColony(state, {
      day: 12,
      specialization: 'agrarian_breadbasket',
      founders: [{ id: 'c1', name: 'Rowan Drake', isAdult: true }],
      supplies,
    });
    check(
      !dupRes.ok && supplySnapshot(supplies) === beforeDup,
      'Already-stationed adult founder cannot be dispatched to a second Daughter Colony'
    );

    // Found Colony 2: Agrarian Breadbasket
    const woodBefore2 = supplies.wood;
    const steelBefore2 = supplies.steel;
    const mealBefore2 = supplies.meal;
    const silverBefore2 = supplies.silver;
    const f2 = foundDaughterColony(state, {
      day: 12,
      specialization: 'agrarian_breadbasket',
      colonyName: 'Greenbrook Vale',
      regionName: 'Silt River Delta',
      founders: [
        { id: 'c2', name: 'Tessa Lin', isAdult: true },
        { id: 'kid-2', name: 'Milo', isAdult: false },
      ],
      supplies,
    });
    const agriCost = DAUGHTER_COLONY_CATALOG.agrarian_breadbasket.foundingCost;
    check(
      f2.ok &&
        f2.colony !== null &&
        f2.colony.specialization === 'agrarian_breadbasket' &&
        f2.colony.founders.length === 1 &&
        f2.colony.founders[0].id === 'c2',
      'Agrarian Breadbasket founded cleanly and filters out non-adult passengers from founders list'
    );
    check(
      woodBefore2 - supplies.wood === agriCost.wood &&
        steelBefore2 - supplies.steel === agriCost.steel &&
        mealBefore2 - supplies.meal === agriCost.meal &&
        silverBefore2 - supplies.silver === agriCost.silver,
      'Founding Agrarian Breadbasket deducts exact Wood, Steel, Meals, and Silver'
    );

    // Found Colony 3: Xeno-Research Outpost
    const woodBefore3 = supplies.wood;
    const steelBefore3 = supplies.steel;
    const mealBefore3 = supplies.meal;
    const silverBefore3 = supplies.silver;
    const f3 = foundDaughterColony(state, {
      day: 12,
      specialization: 'xeno_research_citadel',
      colonyName: 'Signal Spire',
      regionName: 'Glass Crater Rim',
      founders: [{ id: 'c3', name: 'Dr. Sera Kael', isAdult: true }],
      supplies,
    });
    const xenoCost = DAUGHTER_COLONY_CATALOG.xeno_research_citadel.foundingCost;
    check(
      f3.ok && f3.colony !== null && f3.colony.specialization === 'xeno_research_citadel',
      'Xeno-Research Outpost founded cleanly as 3rd active Daughter Colony'
    );
    check(
      woodBefore3 - supplies.wood === xenoCost.wood &&
        steelBefore3 - supplies.steel === xenoCost.steel &&
        mealBefore3 - supplies.meal === xenoCost.meal &&
        silverBefore3 - supplies.silver === xenoCost.silver,
      'Founding Xeno-Research Outpost deducts exact Wood, Steel, Meals, and Silver'
    );
    check(
      state.daughterColonies.length === MAX_ACTIVE_DAUGHTER_COLONIES,
      'State holds max 3 active Daughter Colonies'
    );

    // Max-3 Cap rejection
    const beforeCap = supplySnapshot(supplies);
    const f4 = foundDaughterColony(state, {
      day: 13,
      specialization: 'mining_outpost',
      founders: [{ id: 'c4', name: 'Bram Holt', isAdult: true }],
      supplies,
    });
    check(
      !f4.ok &&
        state.daughterColonies.length === MAX_ACTIVE_DAUGHTER_COLONIES &&
        supplySnapshot(supplies) === beforeCap,
      '4th active Daughter Colony is rejected by max-3 cap with 0 supplies deducted'
    );

    // =========================================================================
    // 3. Daily Stepping, Periodic Bounded Tributes & Paid Upgrades (Tier 1 -> 3)
    // =========================================================================
    const proactiveState = createOffworldMigrationState(4910, 12);
    const tributeSupplies = makeRichSupplies();
    const pm = foundDaughterColony(proactiveState, {
      day: 12,
      specialization: 'mining_outpost',
      founders: [{ id: 'pm1', name: 'Kira Stone', isAdult: true }],
      supplies: tributeSupplies,
    });
    const pa = foundDaughterColony(proactiveState, {
      day: 12,
      specialization: 'agrarian_breadbasket',
      founders: [{ id: 'pa1', name: 'Owen Brooks', isAdult: true }],
      supplies: tributeSupplies,
    });
    const px = foundDaughterColony(proactiveState, {
      day: 12,
      specialization: 'xeno_research_citadel',
      founders: [{ id: 'px1', name: 'Nadia Vance', isAdult: true }],
      supplies: tributeSupplies,
    });
    check(
      pm.ok && pa.ok && px.ok && pm.colony !== null && pa.colony !== null && px.colony !== null,
      'All 3 specializations charter cleanly in tribute-cadence sandbox'
    );

    // Proactively reinforce Colony 1 and verify exact single-colony debit BEFORE reinforcing others
    const proCost1 = computeProactiveReinforceCost(1);
    const steelPreReinf = tributeSupplies.steel;
    const mealPreReinf = tributeSupplies.meal;
    const silverPreReinf = tributeSupplies.silver;
    const pr1 = reinforceDaughterColonyDefense(proactiveState, pm.colony!.id, {
      day: 12,
      supplies: tributeSupplies,
    });
    check(
      pr1.ok &&
        !pr1.repelledActiveRaid &&
        steelPreReinf - tributeSupplies.steel === proCost1.steel &&
        mealPreReinf - tributeSupplies.meal === proCost1.meal &&
        silverPreReinf - tributeSupplies.silver === proCost1.silver &&
        pr1.newGarrisonStrength === 58,
      'Proactive paid defense reinforcement deducts exact Steel, Meals, Silver and raises garrison (34 -> 58)'
    );
    reinforceDaughterColonyDefense(proactiveState, pa.colony!.id, {
      day: 12,
      supplies: tributeSupplies,
    });
    reinforceDaughterColonyDefense(proactiveState, px.colony!.id, {
      day: 12,
      supplies: tributeSupplies,
    });

    // Step Days 13..15 (3 days -> no tributes yet, growth progresses)
    for (let d = 13; d <= 15; d += 1) {
      const step = stepOffworldMigrationDaily(proactiveState, { day: d, supplies: tributeSupplies });
      check(
        step.tributeDeliveries.length === 0,
        `Day ${d} (before 4-day cycle) delivers 0 tributes`
      );
    }
    check(
      pm.colony!.ageDays === 3 && pm.colony!.growthProgress === 48,
      'Daily stepping advances Daughter Colony age (3d) and growth progress (48/100)'
    );

    // Day 16 (4th day since Day 12): Mining & Agrarian deliver Tier 1 tributes; Xeno waits for Day 17 (5-day cycle)
    const steelBeforeDay16 = tributeSupplies.steel;
    const stoneBeforeDay16 = tributeSupplies.stone;
    const rawFoodBeforeDay16 = tributeSupplies.raw_food;
    const clothBeforeDay16 = tributeSupplies.cloth;
    const compBeforeDay16 = tributeSupplies.component;
    const step16 = stepOffworldMigrationDaily(proactiveState, { day: 16, supplies: tributeSupplies });
    check(
      step16.tributeDeliveries.length === 2,
      'Day 16 delivers exactly 2 tributes (Mining Outpost + Agrarian Breadbasket on 4-day cycle)'
    );
    check(
      tributeSupplies.steel - steelBeforeDay16 === 14 &&
        tributeSupplies.stone - stoneBeforeDay16 === 18,
      'Mining Outpost Tier 1 tribute credits exact +14 Steel and +18 Stone'
    );
    check(
      tributeSupplies.raw_food - rawFoodBeforeDay16 === 22 &&
        tributeSupplies.cloth - clothBeforeDay16 === 10,
      'Agrarian Breadbasket Tier 1 tribute credits exact +22 Raw Food and +10 Cloth'
    );
    check(
      tributeSupplies.component === compBeforeDay16 && step16.totalResearchYield === 0,
      'Xeno-Research Outpost does not fire early on Day 16 (strict 5-day cadence)'
    );

    // Day 17 (5th day): Xeno-Research Outpost delivers Components + Research Points + Alien Signal Intel
    const compBeforeDay17 = tributeSupplies.component;
    const step17 = stepOffworldMigrationDaily(proactiveState, { day: 17, supplies: tributeSupplies });
    check(
      step17.tributeDeliveries.length === 1 &&
        step17.tributeDeliveries[0].specialization === 'xeno_research_citadel',
      'Day 17 delivers Xeno-Research Outpost Tier 1 tribute on exact 5-day cycle'
    );
    check(
      tributeSupplies.component - compBeforeDay17 === 2 &&
        step17.totalResearchYield === 35 &&
        step17.totalAlienSignalIntel === 1 &&
        proactiveState.accumulatedResearchPoints === 35 &&
        proactiveState.accumulatedAlienSignalIntel === 1,
      'Xeno-Research Outpost Tier 1 tribute grants +2 Components, +35 Research Points, +1 Alien Signal Intel'
    );

    // Upgrade shortfall rejection (0 supplies deducted)
    const poorUpgradePool = createColonySupplyPool({ wood: 50, steel: 50, meal: 5, silver: 50 });
    const poorSnap = supplySnapshot(poorUpgradePool);
    const upFail = upgradeDaughterColony(proactiveState, pm.colony!.id, {
      day: 17,
      supplies: poorUpgradePool,
    });
    check(
      !upFail.ok &&
        pm.colony!.tier === 1 &&
        supplySnapshot(poorUpgradePool) === poorSnap &&
        (upFail.missingSupplies.silver ?? 0) > 0,
      'Upgrade shortfall rejects atomically with 0 supplies deducted and tier unchanged'
    );

    // Paid Upgrade Tier 1 -> 2 -> 3 with exact cost verification
    const mineUp2Cost = DAUGHTER_COLONY_CATALOG.mining_outpost.upgradeCosts[2];
    const woodPreUp2 = tributeSupplies.wood;
    const steelPreUp2 = tributeSupplies.steel;
    const mealPreUp2 = tributeSupplies.meal;
    const silverPreUp2 = tributeSupplies.silver;
    const upM2 = upgradeDaughterColony(proactiveState, pm.colony!.id, { day: 17, supplies: tributeSupplies });
    check(
      upM2.ok &&
        upM2.previousTier === 1 &&
        upM2.newTier === 2 &&
        woodPreUp2 - tributeSupplies.wood === mineUp2Cost.wood &&
        steelPreUp2 - tributeSupplies.steel === mineUp2Cost.steel &&
        mealPreUp2 - tributeSupplies.meal === mineUp2Cost.meal &&
        silverPreUp2 - tributeSupplies.silver === mineUp2Cost.silver,
      'Mining Outpost Tier 1 -> 2 upgrade deducts exact paid supplies'
    );

    // Tier 3 requires Components too — verify Component shortfall rejected atomically
    const noCompPool = createColonySupplyPool({ wood: 1000, steel: 1000, meal: 500, silver: 2000, component: 2 });
    const noCompSnap = supplySnapshot(noCompPool);
    const upM3Short = upgradeDaughterColony(proactiveState, pm.colony!.id, { day: 18, supplies: noCompPool });
    check(
      !upM3Short.ok &&
        upM3Short.missingSupplies.component === 2 &&
        supplySnapshot(noCompPool) === noCompSnap &&
        pm.colony!.tier === 2,
      'Tier 3 upgrade Component shortfall rejects atomically with 0 supplies deducted'
    );

    const compPreUp3 = tributeSupplies.component;
    const upM3 = upgradeDaughterColony(proactiveState, pm.colony!.id, { day: 18, supplies: tributeSupplies });
    const upM4 = upgradeDaughterColony(proactiveState, pm.colony!.id, { day: 18, supplies: tributeSupplies });
    check(
      upM3.ok &&
        upM3.newTier === 3 &&
        compPreUp3 - tributeSupplies.component === DAUGHTER_COLONY_CATALOG.mining_outpost.upgradeCosts[3].component,
      'Mining Outpost Tier 2 -> 3 upgrade deducts exact Components and reaches Tier 3'
    );
    check(!upM4.ok && pm.colony!.tier === MAX_DAUGHTER_COLONY_TIER, 'Mining Outpost caps strictly at Tier 3');

    const upA2 = upgradeDaughterColony(proactiveState, pa.colony!.id, { day: 17, supplies: tributeSupplies });
    const upA3 = upgradeDaughterColony(proactiveState, pa.colony!.id, { day: 18, supplies: tributeSupplies });
    const upX2 = upgradeDaughterColony(proactiveState, px.colony!.id, { day: 17, supplies: tributeSupplies });
    const upX3 = upgradeDaughterColony(proactiveState, px.colony!.id, { day: 18, supplies: tributeSupplies });
    check(upA2.ok && upA3.ok && pa.colony!.tier === 3, 'Agrarian Breadbasket upgrades cleanly Tier 1 -> 2 -> 3');
    check(upX2.ok && upX3.ok && px.colony!.tier === 3, 'Xeno-Research Outpost upgrades cleanly Tier 1 -> 2 -> 3');

    // Verify Tier 3 bounded tribute payouts on next delivery cycle (Days 18..22)
    for (const c of proactiveState.daughterColonies) {
      reinforceDaughterColonyDefense(proactiveState, c.id, { day: 18, supplies: tributeSupplies });
      reinforceDaughterColonyDefense(proactiveState, c.id, { day: 18, supplies: tributeSupplies });
    }
    let tier3MineHit = false;
    let tier3AgriHit = false;
    let tier3XenoHit = false;
    for (let d = 18; d <= 22; d += 1) {
      const s = stepOffworldMigrationDaily(proactiveState, { day: d, supplies: tributeSupplies });
      for (const t of s.tributeDeliveries) {
        if (t.specialization === 'mining_outpost' && t.tier === 3) {
          tier3MineHit = t.resources.steel === 32 && t.resources.stone === 40;
        }
        if (t.specialization === 'agrarian_breadbasket' && t.tier === 3) {
          tier3AgriHit = t.resources.raw_food === 48 && t.resources.cloth === 22;
        }
        if (t.specialization === 'xeno_research_citadel' && t.tier === 3) {
          tier3XenoHit =
            t.resources.component === 5 && t.researchPoints === 80 && t.alienSignalIntel === 3;
        }
      }
    }
    check(tier3MineHit, 'Mining Outpost Tier 3 tribute delivers exact bounded +32 Steel & +40 Stone');
    check(tier3AgriHit, 'Agrarian Breadbasket Tier 3 tribute delivers exact bounded +48 Raw Food & +22 Cloth');
    check(tier3XenoHit, 'Xeno-Research Outpost Tier 3 tribute delivers exact bounded +5 Components, +80 Research, +3 Alien Intel');

    // =========================================================================
    // 4. Frontier Raids, Paid Defense Reinforcement, Breach & Garrison Hold
    // =========================================================================
    const raidState = createOffworldMigrationState(7711, 12);
    const raidSupplies = makeRichSupplies();
    const rc1 = foundDaughterColony(raidState, {
      day: 12,
      specialization: 'mining_outpost',
      colonyName: 'Basalt Watch',
      founders: [{ id: 'rf1', name: 'Doran Pike', isAdult: true }],
      supplies: raidSupplies,
    });
    const rc2 = foundDaughterColony(raidState, {
      day: 12,
      specialization: 'agrarian_breadbasket',
      colonyName: 'Amber Meadow',
      founders: [{ id: 'rf2', name: 'Lina Crest', isAdult: true }],
      supplies: raidSupplies,
    });
    const rc3 = foundDaughterColony(raidState, {
      day: 12,
      specialization: 'xeno_research_citadel',
      colonyName: 'Monolith Keep',
      founders: [{ id: 'rf3', name: 'Tarek Sol', isAdult: true }],
      supplies: raidSupplies,
    });
    check(
      rc1.ok && rc2.ok && rc3.ok && rc1.colony !== null && rc2.colony !== null && rc3.colony !== null,
      'Founded 3 colonies for frontier raid verification'
    );

    // Fortify Colony 3 garrison proactively so it holds autonomously
    reinforceDaughterColonyDefense(raidState, rc3.colony!.id, { day: 12, supplies: raidSupplies });
    reinforceDaughterColonyDefense(raidState, rc3.colony!.id, { day: 12, supplies: raidSupplies });
    reinforceDaughterColonyDefense(raidState, rc3.colony!.id, { day: 12, supplies: raidSupplies });
    check(rc3.colony!.garrisonStrength === 100, 'Proactive paid reinforcements cap garrison cleanly at 100');

    // Trigger raid on Colony 1 (low garrison 34 vs honest threat >= 50 -> alert_raised)
    const raidStep1 = stepOffworldMigrationDaily(raidState, {
      day: 15,
      supplies: raidSupplies,
      forceRaidColonyId: rc1.colony!.id,
    });
    const alertEvt = raidStep1.raidEvents.find((e) => e.colonyId === rc1.colony!.id);
    check(
      Boolean(alertEvt && alertEvt.outcome === 'alert_raised' && alertEvt.threatStrength >= 50),
      'Frontier raid raises active alert with honest un-nerfed threatStrength (>= 50)'
    );
    check(
      rc1.colony!.activeRaid !== null && rc1.colony!.status === 'under_raid',
      'Besieged colony enters under_raid status with active raid incident'
    );

    // While under raid: upgrade is blocked & shortfall reinforcement is rejected atomically
    const upBlocked = upgradeDaughterColony(raidState, rc1.colony!.id, {
      day: 15,
      supplies: raidSupplies,
    });
    check(!upBlocked.ok, 'Cannot upgrade a Daughter Colony while under an active frontier raid');

    const brokePool = createColonySupplyPool({ steel: 10, meal: 2, silver: 10 });
    const brokeSnap = supplySnapshot(brokePool);
    const reinfShort = reinforceDaughterColonyDefense(raidState, rc1.colony!.id, {
      day: 16,
      supplies: brokePool,
    });
    check(
      !reinfShort.ok &&
        rc1.colony!.activeRaid !== null &&
        supplySnapshot(brokePool) === brokeSnap,
      'Defense reinforcement shortfall rejects atomically with 0 deducted and raid still active'
    );

    // Tribute is paused during active raid (Day 16 step)
    const stepUnderRaid = stepOffworldMigrationDaily(raidState, { day: 16, supplies: raidSupplies });
    check(
      !stepUnderRaid.tributeDeliveries.some((t) => t.colonyId === rc1.colony!.id),
      'Tribute delivery is paused while Daughter Colony is under frontier raid'
    );

    // Paid defense reinforcement repels active raid with exact debit
    const raidCost = { ...rc1.colony!.activeRaid!.reinforceCost };
    const steelPre = raidSupplies.steel;
    const mealPre = raidSupplies.meal;
    const silverPre = raidSupplies.silver;
    const reinfOk = reinforceDaughterColonyDefense(raidState, rc1.colony!.id, {
      day: 16,
      supplies: raidSupplies,
    });
    check(
      reinfOk.ok &&
        reinfOk.repelledActiveRaid &&
        rc1.colony!.activeRaid === null &&
        rc1.colony!.status === 'active' &&
        rc1.colony!.raidsRepelled === 1,
      'Paid defense reinforcement repels active raid and restores active colony status'
    );
    check(
      steelPre - raidSupplies.steel === raidCost.steel &&
        mealPre - raidSupplies.meal === raidCost.meal &&
        silverPre - raidSupplies.silver === raidCost.silver,
      'Paid defense reinforcement deducts exact Steel, Meals, and Silver'
    );

    // Trigger raid on fortified Colony 3 (garrison 100 >= threat -> garrison_held with real wear!)
    const preHoldGarrison = rc3.colony!.garrisonStrength;
    const preHoldIntegrity = rc3.colony!.integrity;
    const holdStep = stepOffworldMigrationDaily(raidState, {
      day: 17,
      supplies: raidSupplies,
      forceRaidColonyId: rc3.colony!.id,
    });
    const holdEvt = holdStep.raidEvents.find((e) => e.colonyId === rc3.colony!.id);
    check(
      Boolean(holdEvt && holdEvt.outcome === 'garrison_held') && rc3.colony!.activeRaid === null,
      'Fortified garrison holds autonomously against frontier raid'
    );
    check(
      rc3.colony!.garrisonStrength === preHoldGarrison - 12 &&
        rc3.colony!.integrity === preHoldIntegrity - 6,
      'Autonomous garrison hold pays real wear (-12 garrison, -6 integrity, zero infinite free defense)'
    );

    // Trigger raid on Colony 2 and ignore past deadline -> real raid_breach damage!
    stepOffworldMigrationDaily(raidState, {
      day: 18,
      supplies: raidSupplies,
      forceRaidColonyId: rc2.colony!.id,
    });
    check(
      rc2.colony!.activeRaid !== null && rc2.colony!.activeRaid.deadlineDay === 20,
      'Colony 2 raid sets 2-day reinforcement deadline (Day 20)'
    );
    stepOffworldMigrationDaily(raidState, { day: 19, supplies: raidSupplies });
    stepOffworldMigrationDaily(raidState, { day: 20, supplies: raidSupplies });
    const preBreachGrowth = rc2.colony!.growthProgress;
    const breachStep = stepOffworldMigrationDaily(raidState, { day: 21, supplies: raidSupplies });
    const breachEvt = breachStep.raidEvents.find((e) => e.colonyId === rc2.colony!.id);
    check(
      Boolean(breachEvt && breachEvt.outcome === 'raid_breach') &&
        rc2.colony!.integrity === 62 &&
        rc2.colony!.activeRaid === null &&
        rc2.colony!.growthProgress === preBreachGrowth,
      'Unanswered frontier raid past deadline breaches Colony 2 (integrity 100 -> 62, growth paused on breach day)'
    );

    // Second ignored raid pushes Colony 2 into 'damaged' state (< 35% integrity -> pauses tribute until paid repair)
    stepOffworldMigrationDaily(raidState, {
      day: 25,
      supplies: raidSupplies,
      forceRaidColonyId: rc2.colony!.id,
    });
    const breach2 = stepOffworldMigrationDaily(raidState, { day: 28, supplies: raidSupplies });
    check(
      rc2.colony!.integrity === 24 &&
        rc2.colony!.status === 'damaged' &&
        breach2.raidEvents.some((e) => e.colonyId === rc2.colony!.id && e.outcome === 'raid_breach'),
      'Repeatedly unreinforced raids push Daughter Colony into damaged status (< 35% integrity)'
    );
    const dmgUpgradeFail = upgradeDaughterColony(raidState, rc2.colony!.id, {
      day: 29,
      supplies: raidSupplies,
    });
    check(!dmgUpgradeFail.ok, 'Damaged Daughter Colony cannot upgrade until paid repairs restore it');
    const repairOk = reinforceDaughterColonyDefense(raidState, rc2.colony!.id, {
      day: 29,
      supplies: raidSupplies,
    });
    check(
      repairOk.ok && rc2.colony!.integrity >= 35 && rc2.colony!.status === 'active',
      'Paid reinforcement repairs damaged Daughter Colony back to active status'
    );

    // Verify natural deterministic raid occurs without forceRaidColonyId over multi-day window
    const naturalRaidState = createOffworldMigrationState(2026, 12);
    const naturalSupplies = makeRichSupplies();
    foundDaughterColony(naturalRaidState, {
      day: 12,
      specialization: 'mining_outpost',
      founders: [{ id: 'nat1', name: 'Soren Bell', isAdult: true }],
      supplies: naturalSupplies,
    });
    let naturalRaidsSeen = 0;
    for (let d = 13; d <= 36; d += 1) {
      const s = stepOffworldMigrationDaily(naturalRaidState, { day: d, supplies: naturalSupplies });
      naturalRaidsSeen += s.raidEvents.length;
      if (naturalRaidState.daughterColonies[0].activeRaid) {
        reinforceDaughterColonyDefense(naturalRaidState, naturalRaidState.daughterColonies[0].id, {
          day: d,
          supplies: naturalSupplies,
        });
      }
    }
    check(
      naturalRaidsSeen >= 1,
      `Natural deterministic daily stepping triggers frontier raids without forced hooks (seen=${naturalRaidsSeen})`
    );

    // =========================================================================
    // 5. Off-World Launch Readiness Evaluator (All 4 Exoplanets & Gates)
    // =========================================================================
    const evalState = createOffworldMigrationState(5501, 40);
    const launchSupplies = makeRichSupplies();
    const baseManifest = makeBaseManifest();

    // No starship and no gravship -> blocked
    const noVessel = evaluateOffworldLaunchReadiness(evalState, {
      exoplanetId: 'verdant_gaia',
      starship: null,
      alienTech: null,
      supplies: launchSupplies,
      manifest: baseManifest,
    });
    check(
      !noVessel.ready && noVessel.vesselMode === 'none' && noVessel.blockers.length >= 1,
      'Launch blocked when neither Modular Starship nor Xeno-Drive Gravship is built'
    );
    check(
      !SNAKE_CASE_REGEX.test(noVessel.summary) &&
        noVessel.blockers.every((b) => !SNAKE_CASE_REGEX.test(b)),
      'No-vessel readiness summary and blockers contain zero snake_case'
    );

    // Individual Modular Starship module checks
    const noReactor = evaluateOffworldLaunchReadiness(evalState, {
      exoplanetId: 'verdant_gaia',
      starship: { ...makeCompleteStarship(), hasReactor: false },
      alienTech: null,
      supplies: launchSupplies,
      manifest: baseManifest,
    });
    const fewBeams = evaluateOffworldLaunchReadiness(evalState, {
      exoplanetId: 'verdant_gaia',
      starship: { ...makeCompleteStarship(), connectedBeams: 1 },
      alienTech: null,
      supplies: launchSupplies,
      manifest: baseManifest,
    });
    const fewEngines = evaluateOffworldLaunchReadiness(evalState, {
      exoplanetId: 'verdant_gaia',
      starship: { ...makeCompleteStarship(), connectedEngines: 1 },
      alienTech: null,
      supplies: launchSupplies,
      manifest: baseManifest,
    });
    const noAiCore = evaluateOffworldLaunchReadiness(evalState, {
      exoplanetId: 'verdant_gaia',
      starship: { ...makeCompleteStarship(), connectedAiCores: 0 },
      alienTech: null,
      supplies: launchSupplies,
      manifest: baseManifest,
    });
    const fewCaskets = evaluateOffworldLaunchReadiness(evalState, {
      exoplanetId: 'verdant_gaia',
      starship: { ...makeCompleteStarship(1) },
      alienTech: null,
      supplies: launchSupplies,
      manifest: baseManifest,
    });
    const detachedHull = evaluateOffworldLaunchReadiness(evalState, {
      exoplanetId: 'verdant_gaia',
      starship: { ...makeCompleteStarship(), hullComplete: false },
      alienTech: null,
      supplies: launchSupplies,
      manifest: baseManifest,
    });
    check(!noReactor.ready && !noReactor.modularStarshipReady, 'Starship blocked without Reactor');
    check(!fewBeams.ready && !fewBeams.modularStarshipReady, 'Starship blocked with 1/2 Structural Beams');
    check(!fewEngines.ready && !fewEngines.modularStarshipReady, 'Starship blocked with 1/2 Thruster Engines');
    check(!noAiCore.ready && !noAiCore.modularStarshipReady, 'Starship blocked without AI Core');
    check(!fewCaskets.ready && !fewCaskets.modularStarshipReady, 'Starship blocked with fewer Cryptosleep Caskets than departing founders');
    check(!detachedHull.ready && !detachedHull.modularStarshipReady, 'Starship blocked when hullComplete is false (detached modules)');

    // Modular Starship without Alien Tech -> Ready for Gaia, Forge, Crimson; BLOCKED for Archon Prime!
    const gaiaStarship = evaluateOffworldLaunchReadiness(evalState, {
      exoplanetId: 'verdant_gaia',
      starship: makeCompleteStarship(),
      alienTech: { xenoDriveGravshipBuilt: 0, decodedAlienBlueprints: [] },
      supplies: launchSupplies,
      manifest: baseManifest,
    });
    const forgeStarship = evaluateOffworldLaunchReadiness(evalState, {
      exoplanetId: 'crystalline_forge',
      starship: makeCompleteStarship(),
      alienTech: { xenoDriveGravshipBuilt: 0, decodedAlienBlueprints: [] },
      supplies: launchSupplies,
      manifest: baseManifest,
    });
    const crimsonStarship = evaluateOffworldLaunchReadiness(evalState, {
      exoplanetId: 'crimson_frontier',
      starship: makeCompleteStarship(),
      alienTech: { xenoDriveGravshipBuilt: 0, decodedAlienBlueprints: [] },
      supplies: launchSupplies,
      manifest: baseManifest,
    });
    const archonBlocked = evaluateOffworldLaunchReadiness(evalState, {
      exoplanetId: 'archon_relic_world',
      starship: makeCompleteStarship(),
      alienTech: { xenoDriveGravshipBuilt: 0, decodedAlienBlueprints: [] },
      supplies: launchSupplies,
      manifest: baseManifest,
    });
    check(gaiaStarship.ready && gaiaStarship.vesselMode === 'modular_starship', 'Modular Starship ready for Verdant Gaia-IV');
    check(forgeStarship.ready && forgeStarship.vesselMode === 'modular_starship', 'Modular Starship ready for Crystalline Forge-IX');
    check(crimsonStarship.ready && crimsonStarship.vesselMode === 'modular_starship', 'Modular Starship ready for Crimson Frontier');
    check(
      !archonBlocked.ready &&
        archonBlocked.modularStarshipReady &&
        !archonBlocked.alienTechGateMet &&
        archonBlocked.blockers.some((b) => b.includes('Archon Prime')),
      'Archon Prime strictly blocks Modular Starship without Xeno-Drive Gravship or decoded Alien Tech'
    );

    // Complete Modular Starship WITH 1 decoded Alien Tech unlocks Archon Prime
    const archonWithDecoded = evaluateOffworldLaunchReadiness(evalState, {
      exoplanetId: 'archon_relic_world',
      starship: makeCompleteStarship(),
      alienTech: { xenoDriveGravshipBuilt: 0, decodedAlienBlueprints: ['phase_lance_rifle'] },
      supplies: launchSupplies,
      manifest: makeBaseManifest(['phase_lance_rifle']),
    });
    check(
      archonWithDecoded.ready &&
        archonWithDecoded.alienTechGateMet &&
        archonWithDecoded.vesselMode === 'modular_starship',
      'Decoded Alien Tech unlocks Archon Prime for a complete Modular Starship'
    );

    // Built Xeno-Drive Gravship WITHOUT Modular Starship unlocks ALL 4 exoplanets including Archon Prime!
    for (const exoId of EXOPLANET_IDS) {
      const gravReady = evaluateOffworldLaunchReadiness(evalState, {
        exoplanetId: exoId,
        starship: null,
        alienTech: {
          xenoDriveGravshipBuilt: 1,
          decodedAlienBlueprints: ['xeno_drive_gravship', 'phase_lance_rifle'],
          ascendedAndroidCount: 2,
        },
        supplies: launchSupplies,
        manifest: makeBaseManifest(['xeno_drive_gravship', 'phase_lance_rifle']),
      });
      check(
        gravReady.ready &&
          gravReady.xenoDriveGravshipReady &&
          gravReady.vesselMode === 'xeno_drive_gravship',
        `Xeno-Drive Gravship passes vessel and tech gates for ${EXOPLANET_CATALOG[exoId].name}`
      );
    }

    // Dual fleet mode when both Modular Starship and Xeno-Drive Gravship are built
    const dualFleet = evaluateOffworldLaunchReadiness(evalState, {
      exoplanetId: 'crimson_frontier',
      starship: makeCompleteStarship(),
      alienTech: {
        xenoDriveGravshipBuilt: 1,
        decodedAlienBlueprints: ['xeno_drive_gravship'],
        ascendedAndroidCount: 2,
      },
      supplies: launchSupplies,
      manifest: makeBaseManifest(['xeno_drive_gravship']),
    });
    check(
      dualFleet.ready && dualFleet.vesselMode === 'dual_fleet',
      'Building both Modular Starship and Xeno-Drive Gravship reports dual_fleet vessel mode'
    );

    // Strict Chemfuel & Meals shortfall checks (0 deducted on failed launch!)
    const lowFuelPool = createColonySupplyPool({ chemfuel: 159, meal: 45 });
    const lowFuelSnap = supplySnapshot(lowFuelPool);
    const lowFuelExec = executeOffworldPlanetMigration(evalState, {
      day: 42,
      colonyName: 'Solace Point',
      eraReached: 'spacer',
      exoplanetId: 'verdant_gaia',
      starship: makeCompleteStarship(),
      alienTech: null,
      supplies: lowFuelPool,
      manifest: baseManifest,
    });
    check(
      !lowFuelExec.ok &&
        !lowFuelExec.readiness.fuelReady &&
        lowFuelExec.readiness.missingSupplies.chemfuel === 1 &&
        supplySnapshot(lowFuelPool) === lowFuelSnap &&
        evalState.worldNumber === 1,
      '1 Chemfuel shortfall blocks migration atomically with 0 Chemfuel/Meals deducted'
    );

    const lowMealPool = createColonySupplyPool({ chemfuel: 500, meal: 44 });
    const lowMealSnap = supplySnapshot(lowMealPool);
    const lowMealExec = executeOffworldPlanetMigration(evalState, {
      day: 42,
      colonyName: 'Solace Point',
      eraReached: 'spacer',
      exoplanetId: 'verdant_gaia',
      starship: makeCompleteStarship(),
      alienTech: null,
      supplies: lowMealPool,
      manifest: baseManifest,
    });
    check(
      !lowMealExec.ok &&
        lowMealExec.readiness.missingSupplies.meal === 1 &&
        supplySnapshot(lowMealPool) === lowMealSnap,
      '1 Meal shortfall blocks migration atomically with 0 Chemfuel/Meals deducted'
    );

    // Manifest anti-cheat / capacity checks
    const emptyManifestCheck = evaluateOffworldLaunchReadiness(evalState, {
      exoplanetId: 'verdant_gaia',
      starship: makeCompleteStarship(),
      alienTech: null,
      supplies: launchSupplies,
      manifest: { founders: [], androids: [], knowledgeBooks: [], decodedAlienBlueprints: [] },
    });
    const smuggleBpCheck = evaluateOffworldLaunchReadiness(evalState, {
      exoplanetId: 'verdant_gaia',
      starship: makeCompleteStarship(),
      alienTech: { xenoDriveGravshipBuilt: 0, decodedAlienBlueprints: ['phase_lance_rifle'] },
      supplies: launchSupplies,
      manifest: makeBaseManifest(['phase_lance_rifle', 'zero_point_generator']),
    });
    const tooManyAndroids = evaluateOffworldLaunchReadiness(evalState, {
      exoplanetId: 'verdant_gaia',
      starship: makeCompleteStarship(),
      alienTech: { xenoDriveGravshipBuilt: 0, decodedAlienBlueprints: [], ascendedAndroidCount: 0 },
      supplies: launchSupplies,
      manifest: baseManifest,
    });
    const tooManyFounders = evaluateOffworldLaunchReadiness(evalState, {
      exoplanetId: 'verdant_gaia',
      starship: makeCompleteStarship(8),
      alienTech: null,
      supplies: launchSupplies,
      manifest: {
        founders: Array.from({ length: MAX_CARRYOVER_FOUNDERS + 1 }, (_, i) => ({
          id: `f-${i}`,
          name: `Founder ${i + 1}`,
        })),
        androids: [],
        knowledgeBooks: [],
        decodedAlienBlueprints: [],
      },
    });
    const tooManyBooks = evaluateOffworldLaunchReadiness(evalState, {
      exoplanetId: 'verdant_gaia',
      starship: makeCompleteStarship(4),
      alienTech: null,
      supplies: launchSupplies,
      manifest: {
        ...baseManifest,
        knowledgeBooks: Array.from({ length: MAX_CARRYOVER_BOOKS + 1 }, (_, i) => ({
          id: `b-${i}`,
          title: `Codex ${i + 1}`,
          doctrineId: `doc-${i}`,
        })),
      },
    });
    const tooManyCapAndroids = evaluateOffworldLaunchReadiness(evalState, {
      exoplanetId: 'verdant_gaia',
      starship: makeCompleteStarship(4),
      alienTech: { xenoDriveGravshipBuilt: 1, decodedAlienBlueprints: [], ascendedAndroidCount: 10 },
      supplies: launchSupplies,
      manifest: {
        ...baseManifest,
        androids: Array.from({ length: MAX_CARRYOVER_ANDROIDS + 1 }, (_, i) => ({
          id: `a-${i}`,
          name: `Unit-${i + 1}`,
        })),
      },
    });
    const tooManyCapBps = evaluateOffworldLaunchReadiness(evalState, {
      exoplanetId: 'verdant_gaia',
      starship: makeCompleteStarship(4),
      alienTech: {
        xenoDriveGravshipBuilt: 1,
        decodedAlienBlueprints: Array.from({ length: MAX_CARRYOVER_BLUEPRINTS + 1 }, (_, i) => `bp-${i}`),
        ascendedAndroidCount: 2,
      },
      supplies: launchSupplies,
      manifest: makeBaseManifest(Array.from({ length: MAX_CARRYOVER_BLUEPRINTS + 1 }, (_, i) => `bp-${i}`)),
    });
    check(!emptyManifestCheck.ready, 'Manifest blocks empty departure roster');
    check(!smuggleBpCheck.ready, 'Manifest blocks un-decoded Alien Blueprint smuggling');
    check(!tooManyAndroids.ready, 'Manifest blocks exceeding real ascended Xeno-Android count');
    check(!tooManyFounders.ready, 'Manifest blocks exceeding Dynasty Founder capacity cap');
    check(!tooManyBooks.ready, 'Manifest blocks exceeding Knowledge Book capacity cap');
    check(!tooManyCapAndroids.ready, 'Manifest blocks exceeding Xeno-Android capacity cap');
    check(!tooManyCapBps.ready, 'Manifest blocks exceeding Alien Blueprint capacity cap');
    check(
      smuggleBpCheck.blockers.every((b) => !SNAKE_CASE_REGEX.test(b)) &&
        formatPlainAlienBlueprintName('zero_point_generator') === 'Zero-Point Generator',
      'Manifest blockers format blueprint names in plain English with 0 snake_case'
    );

    // =========================================================================
    // 6. Full Multi-World Ascension Chain (World #1 -> #2 -> #3 -> #4 -> #5)
    // =========================================================================
    const ascensionSupplies = makeRichSupplies();
    const fuelBeforeW1 = ascensionSupplies.chemfuel;
    const mealBeforeW1 = ascensionSupplies.meal;

    const w1AlienCtx: AlienTechLaunchContext = {
      xenoDriveGravshipBuilt: 0,
      decodedAlienBlueprints: ['phase_lance_rifle', 'zero_point_generator'],
      ascendedAndroidCount: 2,
    };

    // World #1 (with 3 active Daughter Colonies from Section 2!) launches to Verdant Gaia-IV
    const mig1 = executeOffworldPlanetMigration(state, {
      day: 45,
      colonyName: 'Dawnwatch Citadel',
      dynastyName: 'House Vance',
      eraReached: 'spacer',
      exoplanetId: 'verdant_gaia',
      starship: makeCompleteStarship(4),
      alienTech: w1AlienCtx,
      supplies: ascensionSupplies,
      manifest: makeBaseManifest(['phase_lance_rifle', 'zero_point_generator']),
    });
    check(mig1.ok && mig1.seedManifest !== null && mig1.legacyRecord !== null, 'World #1 -> World #2 ascension to Verdant Gaia-IV succeeds');
    check(
      fuelBeforeW1 - ascensionSupplies.chemfuel === EXOPLANET_CATALOG.verdant_gaia.launchCost.chemfuel &&
        mealBeforeW1 - ascensionSupplies.meal === EXOPLANET_CATALOG.verdant_gaia.launchCost.meal,
      'World #1 launch deducts exact Verdant Gaia-IV Chemfuel (160) and Meals (45)'
    );
    check(
      state.worldNumber === 2 &&
        state.currentPlanetName === 'Verdant Gaia-IV' &&
        state.currentExoplanetId === 'verdant_gaia' &&
        state.totalMigrationsCompleted === 1 &&
        state.alliedStarFederationPartners === 3 &&
        state.totalLegacyPrestige === 120 &&
        state.daughterColonies.length === 0,
      'World #1 -> World #2 updates worldNumber, converts 3 Daughter Colonies to Allied Star-Federation Partners, and resets local planet outposts'
    );
    check(
      mig1.legacyRecord!.worldNumber === 1 &&
        mig1.legacyRecord!.colonyName === 'Dawnwatch Citadel' &&
        mig1.legacyRecord!.foundingDynastyName === 'House Vance' &&
        mig1.legacyRecord!.androidCount === 1 &&
        mig1.legacyRecord!.knowledgeBookCount === 2 &&
        mig1.legacyRecord!.alienBlueprintsCarried.length === 2 &&
        mig1.legacyRecord!.alliedDaughterColoniesLeftBehind === 3 &&
        mig1.legacyRecord!.alliedPartnerNames.length === 3,
      'Interstellar Legacy Archive records complete World #1 history and all 3 Allied Star-Federation Partners'
    );
    check(
      mig1.seedManifest!.worldNumber === 2 &&
        mig1.seedManifest!.startingDay === 1 &&
        mig1.seedManifest!.recommendedBiome === 'temperate' &&
        mig1.seedManifest!.heirloomFounders.length === 2 &&
        mig1.seedManifest!.xenoAndroids.length === 1 &&
        mig1.seedManifest!.knowledgeBooks.length === 2 &&
        mig1.seedManifest!.decodedAlienBlueprints.length === 2 &&
        mig1.seedManifest!.alliedStarFederationPartners === 3 &&
        mig1.seedManifest!.worldModifiers.richSoilMultiplier === 1.35 &&
        !SNAKE_CASE_REGEX.test(mig1.seedManifest!.chronicleHeadline),
      'NewWorldSeedManifest carries approved Dynasty Founders, Xeno-Androids, Knowledge Books, Alien Blueprints, and Gaia modifiers'
    );

    // World #2 -> Crystalline Forge-IX (World #3)
    const mig2 = executeOffworldPlanetMigration(state, {
      day: 78,
      colonyName: 'Gaia Hearth',
      dynastyName: 'House Vance',
      eraReached: 'spacer',
      exoplanetId: 'crystalline_forge',
      starship: makeCompleteStarship(4),
      alienTech: w1AlienCtx,
      supplies: ascensionSupplies,
      manifest: makeBaseManifest(['phase_lance_rifle']),
    });
    check(
      mig2.ok &&
        mig2.seedManifest!.worldNumber === 3 &&
        mig2.seedManifest!.recommendedBiome === 'desert' &&
        mig2.seedManifest!.worldModifiers.geothermalBonus === 3,
      'World #2 -> World #3 ascension to Crystalline Forge-IX carries volcanic mesa modifiers'
    );

    // World #3 -> Archon Prime via Xeno-Drive Gravship (World #4)
    const mig3 = executeOffworldPlanetMigration(state, {
      day: 112,
      colonyName: 'Forge Bastion',
      dynastyName: 'House Vance',
      eraReached: 'alien',
      exoplanetId: 'archon_relic_world',
      starship: null,
      alienTech: {
        xenoDriveGravshipBuilt: 1,
        decodedAlienBlueprints: [
          'phase_lance_rifle',
          'adaptive_phase_exo_armor',
          'xeno_drive_gravship',
          'zero_point_generator',
        ],
        ascendedAndroidCount: 3,
      },
      supplies: ascensionSupplies,
      manifest: makeBaseManifest([
        'phase_lance_rifle',
        'adaptive_phase_exo_armor',
        'xeno_drive_gravship',
      ]),
    });
    check(
      mig3.ok &&
        mig3.seedManifest!.worldNumber === 4 &&
        mig3.seedManifest!.vesselMode === 'xeno_drive_gravship' &&
        mig3.seedManifest!.worldModifiers.alienRuinDensity === 1.8,
      'World #3 -> World #4 ascension to Archon Prime via Xeno-Drive Gravship carries relic world modifiers'
    );

    // World #4 -> Crimson Frontier via Dual Fleet (World #5)
    const mig4 = executeOffworldPlanetMigration(state, {
      day: 155,
      colonyName: 'Archon Sanctum',
      dynastyName: 'House Vance',
      eraReached: 'alien',
      exoplanetId: 'crimson_frontier',
      starship: makeCompleteStarship(4),
      alienTech: {
        xenoDriveGravshipBuilt: 1,
        decodedAlienBlueprints: [
          'phase_lance_rifle',
          'singularity_arc_cannon',
          'adaptive_phase_exo_armor',
          'xeno_drive_gravship',
        ],
        ascendedAndroidCount: 3,
      },
      supplies: ascensionSupplies,
      manifest: makeBaseManifest([
        'phase_lance_rifle',
        'singularity_arc_cannon',
        'xeno_drive_gravship',
      ]),
    });
    check(
      mig4.ok &&
        mig4.seedManifest!.worldNumber === 5 &&
        mig4.seedManifest!.vesselMode === 'dual_fleet' &&
        mig4.seedManifest!.recommendedBiome === 'tundra' &&
        mig4.seedManifest!.worldModifiers.threatScale === 1.65,
      'World #4 -> World #5 ascension to Crimson Frontier via Dual Fleet carries extreme veteran modifiers'
    );
    check(
      state.worldNumber === 5 &&
        state.totalMigrationsCompleted === 4 &&
        state.chartedExoplanets.length === 4 &&
        state.totalLegacyPrestige === 120 + 165 + 240 + 320 &&
        state.legacyArchive.length === 4,
      'World #5 tracks all 4 charted exoplanets, 4 archived worlds, and exact 845 cumulative Legacy Prestige'
    );
    check(
      new Set([
        mig1.seedManifest!.seed,
        mig2.seedManifest!.seed,
        mig3.seedManifest!.seed,
        mig4.seedManifest!.seed,
      ]).size === 4,
      'Each ascended world receives a unique deterministic planet seed'
    );

    // =========================================================================
    // 7. Max-Stress Compact Save (< 2.5 KB), Lossless Round-Trip, Determinism & Digests
    // =========================================================================
    const w5c1 = foundDaughterColony(state, {
      day: 160,
      specialization: 'mining_outpost',
      colonyName: 'Crimson Deep',
      regionName: 'Red Rift Shelf',
      founders: [
        { id: 'w5-1', name: 'Ayla Vance', isAdult: true },
        { id: 'w5-2', name: 'Garrick Shaw', isAdult: true },
      ],
      supplies: ascensionSupplies,
    });
    const w5c2 = foundDaughterColony(state, {
      day: 160,
      specialization: 'agrarian_breadbasket',
      colonyName: 'Frostbloom Dome',
      regionName: 'Thermal Basin',
      founders: [{ id: 'w5-3', name: 'Nora Vale', isAdult: true }],
      supplies: ascensionSupplies,
    });
    const w5c3 = foundDaughterColony(state, {
      day: 160,
      specialization: 'xeno_research_citadel',
      colonyName: 'Starfall Spire',
      regionName: 'Obsidian Spire',
      founders: [{ id: 'w5-4', name: 'Dr. Orin Kael', isAdult: true }],
      supplies: ascensionSupplies,
    });
    check(w5c1.ok && w5c2.ok && w5c3.ok, 'Founded 3 fresh Daughter Colonies on World #5 Crimson Frontier');

    for (const c of state.daughterColonies) {
      upgradeDaughterColony(state, c.id, { day: 161, supplies: ascensionSupplies });
      upgradeDaughterColony(state, c.id, { day: 162, supplies: ascensionSupplies });
    }
    for (let d = 163; d <= 167; d += 1) {
      stepOffworldMigrationDaily(state, { day: d, supplies: ascensionSupplies });
    }
    stepOffworldMigrationDaily(state, {
      day: 168,
      supplies: ascensionSupplies,
      forceRaidColonyId: w5c1.colony!.id,
    });

    const aiMindMax = buildOffworldMigrationAiMindDigest(state);
    const chronicleMax = formatOffworldChronicleDigest(state, 8);
    check(
      aiMindMax.includes('World 5') &&
        aiMindMax.includes('Crimson Frontier') &&
        aiMindMax.includes('3/3 Daughter Colonies') &&
        aiMindMax.includes('845 Legacy Prestige'),
      'Populated AI Mind digest reports World #5, Crimson Frontier, 3/3 colonies, and 845 Legacy Prestige'
    );
    check(!SNAKE_CASE_REGEX.test(aiMindMax), 'Populated AI Mind digest contains zero snake_case tokens');
    check(
      chronicleMax.length > 40 && !SNAKE_CASE_REGEX.test(chronicleMax),
      'Populated Chronicle digest is plain English with 0 snake_case'
    );

    const serializedMax = serializeOffworldMigration(state);
    const saveBytes = getOffworldMigrationSaveBytes(state);
    check(
      saveBytes < OFFWORLD_MIGRATION_MAX_SAVE_BYTES,
      `Max-stress save (3 Tier-3 Daughter Colonies + active raid + 4-planet Ascension Archive) fits strictly under 2.5 KB (${saveBytes} < ${OFFWORLD_MIGRATION_MAX_SAVE_BYTES} bytes)`
    );

    const restored = deserializeOffworldMigration(serializedMax);
    const summaryBefore = getOffworldMigrationSummary(state);
    const summaryAfter = getOffworldMigrationSummary(restored);
    check(
      JSON.stringify(summaryBefore) === JSON.stringify(summaryAfter),
      'Aggregate OffworldMigrationSummary matches 100% after compact save round-trip'
    );
    check(
      restored.seed === state.seed &&
        restored.day === state.day &&
        restored.worldNumber === state.worldNumber &&
        restored.currentPlanetName === state.currentPlanetName &&
        restored.currentExoplanetId === state.currentExoplanetId &&
        restored.totalMigrationsCompleted === state.totalMigrationsCompleted &&
        restored.totalLegacyPrestige === state.totalLegacyPrestige &&
        restored.alliedStarFederationPartners === state.alliedStarFederationPartners &&
        restored.accumulatedResearchPoints === state.accumulatedResearchPoints &&
        restored.accumulatedAlienSignalIntel === state.accumulatedAlienSignalIntel,
      'Compact serialization round-trip preserves all scalar counters and planet identity 100% losslessly'
    );
    check(
      JSON.stringify(restored.chartedExoplanets) === JSON.stringify(state.chartedExoplanets) &&
        JSON.stringify(restored.daughterColonies) === JSON.stringify(state.daughterColonies) &&
        JSON.stringify(restored.legacyArchive) === JSON.stringify(state.legacyArchive),
      'Compact serialization round-trip preserves all 3 Tier-3 Daughter Colonies, active raid, and 4-world Legacy Archive 100% losslessly'
    );
    check(
      buildOffworldMigrationAiMindDigest(restored) === aiMindMax,
      'AI Mind digest matches 100% identically after save/load round-trip'
    );

    const corruptFallback = deserializeOffworldMigration('{not-valid-json');
    check(
      corruptFallback.worldNumber === 1 &&
        corruptFallback.daughterColonies.length === 0 &&
        corruptFallback.legacyArchive.length === 0,
      'Corrupt save JSON gracefully falls back to clean default World 1 state'
    );

    // Determinism parity check: two separate runs with same seed produce byte-identical results
    const runDeterministicScenario = (seed: number) => {
      const s = createOffworldMigrationState(seed, 12);
      const p = makeRichSupplies();
      const c1 = foundDaughterColony(s, {
        day: 12,
        specialization: 'mining_outpost',
        founders: [{ id: 'det-1', name: 'Vera Cole', isAdult: true }],
        supplies: p,
      });
      foundDaughterColony(s, {
        day: 12,
        specialization: 'xeno_research_citadel',
        founders: [{ id: 'det-2', name: 'Jules Park', isAdult: true }],
        supplies: p,
      });
      for (let d = 13; d <= 28; d += 1) {
        stepOffworldMigrationDaily(s, { day: d, supplies: p });
        if (c1.colony && c1.colony.activeRaid) {
          reinforceDaughterColonyDefense(s, c1.colony.id, { day: d, supplies: p });
        }
      }
      const mig = executeOffworldPlanetMigration(s, {
        day: 30,
        colonyName: 'Determina Prime',
        eraReached: 'alien',
        exoplanetId: 'archon_relic_world',
        starship: makeCompleteStarship(),
        alienTech: {
          xenoDriveGravshipBuilt: 1,
          decodedAlienBlueprints: ['xeno_drive_gravship', 'phase_lance_rifle'],
          ascendedAndroidCount: 1,
        },
        supplies: p,
        manifest: makeBaseManifest(['xeno_drive_gravship', 'phase_lance_rifle']),
      });
      return {
        json: serializeOffworldMigration(s),
        seedOut: mig.seedManifest?.seed ?? 0,
        poolSnap: supplySnapshot(p),
      };
    };

    const detA = runDeterministicScenario(9949);
    const detB = runDeterministicScenario(9949);
    const detC = runDeterministicScenario(9950);
    check(
      detA.json === detB.json && detA.seedOut === detB.seedOut && detA.poolSnap === detB.poolSnap,
      'Identical seed produces 100% byte-identical states, supply balances, and new-world seeds'
    );
    check(
      detA.seedOut !== detC.seedOut,
      'Distinct seeds diverge cleanly on generated NewWorldSeedManifest planet seeds'
    );

    // Static hygiene guards (0 Math.random, 0 liveRuntimeBridge)
    const srcPath = path.resolve(process.cwd(), 'src/game/systems/offworldMigration.ts');
    const srcText = fs.readFileSync(srcPath, 'utf8');
    const forbiddenRng = ['Math', '.random'].join('');
    const forbiddenBridge = ['liveRuntime', 'Bridge'].join('');
    check(
      !srcText.includes(forbiddenRng),
      'Source file src/game/systems/offworldMigration.ts contains zero non-seeded RNG calls'
    );
    check(
      !srcText.includes(forbiddenBridge),
      'Source file src/game/systems/offworldMigration.ts contains zero runtime-bridge imports or references'
    );
  } finally {
    Math.random = originalMathRandom;
  }

  const passed = failures.length === 0;
  const summary = passed
    ? `PASS: Wave 49 Track 3 Frontier Daughter Colonies & Off-World Planet Migration Core (${assertions} assertions passed)`
    : `FAIL: Wave 49 Track 3 (${failures.length} failed out of ${assertions}):\n${failures.join('\n')}`;

  return { passed, assertions, summary };
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1] && process.argv[1].includes('wave49OffworldMigration'));

if (isDirectRun) {
  const res = runWave49OffworldMigrationTests();
  console.log(res.summary);
  if (!res.passed) {
    process.exit(1);
  }
}
