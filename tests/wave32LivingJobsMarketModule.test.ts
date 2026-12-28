import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import {
  ALL_DOMESTIC_GOODS,
  ALL_MARKET_COMMODITIES,
  ALL_PROFESSION_IDS,
  COMMODITY_MARKET_CAP_UNITS,
  DAILY_SATURATION_RECOVERY,
  DEFAULT_CAPTIVE_LABOR_CONFIG,
  DEFAULT_EXTERNAL_BASE_PRICES,
  DEFAULT_MARKET_COMMODITY_BASE_PRICES,
  EXPORT_BASE_SELL_FACTOR,
  MAX_DAILY_WAGE,
  MAX_ECONOMY_SAVE_BYTES,
  MAX_MARKET_SATURATION,
  MIN_DAILY_WAGE,
  MIN_SATURATED_EXPORT_MULTIPLIER,
  PROFESSION_CATALOG,
  assignColonyProfessions,
  calculateProfessionWage,
  createInitialDomesticEconomyState,
  decayMarketSaturationDaily,
  deserializeDomesticEconomyState,
  evaluateCaptiveLaborDay,
  getSaturatedExportMultiplier,
  getTotalCirculatingSilver,
  isExtendedCaptiveOvertimeHour,
  isHourInCaptiveShift,
  isHourInNormalWorkerShift,
  measureEconomySaveBytes,
  recordCommodityExportSale,
  serializeDomesticEconomyState,
  setDailyWage,
  setDomesticPrice,
  stepDailyWageAndMarketCycle,
  type DomesticGood,
  type DomesticStock,
  type MarketColonistInput,
  type ProfessionColonistInput,
  type ProfessionId,
} from '../src/game/systems/livingJobsMarket';

function isCleanEnglish(text: string): boolean {
  return (
    typeof text === 'string' &&
    text.trim().length > 0 &&
    !/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(text)
  );
}

function makeColonistPool(count: number): ProfessionColonistInput[] {
  const archetypes: Array<Omit<ProfessionColonistInput, 'id' | 'name'>> = [
    { skills: { growing: 11, cooking: 5, construction: 3 }, passions: { growing: 2 }, trait: 'Green Thumb', age: 27 },
    { skills: { construction: 12, mining: 6, growing: 2 }, passions: { construction: 2 }, trait: 'Industrious', age: 31 },
    { skills: { cooking: 11, growing: 6, medical: 3 }, passions: { cooking: 2 }, trait: 'Gourmand', age: 29 },
    { skills: { medical: 12, intellectual: 7, cooking: 3 }, passions: { medical: 2 }, trait: 'Kind', age: 35 },
    { skills: { shooting: 12, melee: 10, construction: 3 }, passions: { shooting: 2 }, trait: 'Marksman', age: 26 },
    { skills: { mining: 12, construction: 6, melee: 5 }, passions: { mining: 2 }, trait: 'Tough', age: 33 },
    { skills: { construction: 10, mining: 9, melee: 6 }, passions: { construction: 1, mining: 1 }, trait: 'Hard Worker', age: 34 },
    { skills: { construction: 9, growing: 7, intellectual: 5 }, passions: { construction: 1 }, trait: 'Nimble', age: 24 },
    { skills: { intellectual: 13, medical: 6, construction: 2 }, passions: { intellectual: 2 }, trait: 'Bookworm', age: 40 },
    { skills: { intellectual: 10, cooking: 7, construction: 4 }, passions: { intellectual: 1 }, trait: 'Shrewd', age: 36 },
    { skills: { growing: 9, shooting: 7, cooking: 6 }, passions: { growing: 1, shooting: 1 }, trait: 'Marksman', age: 25 },
    { skills: { growing: 8, melee: 8, medical: 4 }, passions: { growing: 1, melee: 1 }, trait: 'Kind', age: 22 },
    { skills: { intellectual: 10, medical: 8, cooking: 3 }, passions: { intellectual: 1 }, trait: 'Pious', age: 44 },
    { skills: { construction: 10, intellectual: 9, mining: 3 }, passions: { construction: 1, intellectual: 1 }, trait: 'Artistic', age: 30 },
    { skills: { growing: 9, construction: 7, shooting: 6, mining: 5 }, passions: { growing: 1 }, trait: 'Hard Worker', age: 28 },
  ];

  const pool: ProfessionColonistInput[] = [];
  for (let i = 0; i < count; i++) {
    const base = archetypes[i % archetypes.length];
    const num = String(i + 1).padStart(2, '0');
    pool.push({
      id: `col_${num}`,
      name: `Colonist ${num}`,
      skills: { ...base.skills },
      passions: base.passions ? { ...base.passions } : undefined,
      trait: base.trait,
      age: base.age,
    });
  }
  return pool;
}

export async function runWave32LivingJobsMarketModuleTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const failures: string[] = [];

  const check = (cond: unknown, label: string) => {
    assertions += 1;
    if (!cond) {
      failures.push(label);
    }
  };

  // =========================================================================
  // 1. 14 Living Professions Catalog Completeness & Metadata Integrity
  // =========================================================================
  {
    const expectedProfessions: ProfessionId[] = [
      'farmer',
      'builder',
      'chef',
      'blacksmith',
      'tailor',
      'doctor',
      'scholar',
      'fisherman',
      'stablehand',
      'merchant',
      'preacher',
      'guard',
      'artisan',
      'miner',
    ];

    check(ALL_PROFESSION_IDS.length === 14, 'ALL_PROFESSION_IDS has exactly 14 professions');
    check(
      Object.keys(PROFESSION_CATALOG).length === 14,
      'PROFESSION_CATALOG contains exactly 14 entries'
    );

    const roleKeys = ['builder', 'miner', 'grower', 'cook', 'doctor', 'hauler', 'researcher'] as const;
    for (const id of expectedProfessions) {
      const def = PROFESSION_CATALOG[id];
      check(Boolean(def), `Catalog entry exists for ${id}`);
      check(def.id === id, `Catalog id matches key for ${id}`);
      check(isCleanEnglish(def.title), `Clean English display title for ${id}`);
      check(isCleanEnglish(def.description), `Clean English description for ${id}`);
      check(
        def.dailyBaseWageWeight >= 0.85 && def.dailyBaseWageWeight <= 1.35,
        `Reasonable wage weight for ${id}`
      );
      check(def.buildingAffinity.length >= 2, `Building affinities defined for ${id}`);
      check(
        roleKeys.every(
          (r) =>
            Number.isInteger(def.workPriorities[r]) &&
            def.workPriorities[r] >= 0 &&
            def.workPriorities[r] <= 4
        ),
        `Valid work priority mapping for ${id}`
      );
      const weightedWage = calculateProfessionWage(id, 10);
      check(
        Number.isInteger(weightedWage) && weightedWage >= 1,
        `calculateProfessionWage returns positive integer for ${id}`
      );
    }
  }

  // =========================================================================
  // 2. 100% Profession Assignment Across 3..15 Colonists (Zero Jobless Adults)
  // =========================================================================
  {
    for (let n = 3; n <= 15; n++) {
      const colonists = makeColonistPool(n);
      const roster = assignColonyProfessions(colonists, {});
      check(
        roster.metrics.capableAdults === n,
        `Size ${n}: capableAdults === ${n}`
      );
      check(
        roster.metrics.assignedAdults === n,
        `Size ${n}: every adult colonist assigned (${roster.metrics.assignedAdults}/${n})`
      );
      check(
        roster.metrics.unassignedAdults === 0,
        `Size ${n}: zero jobless adults`
      );
      check(
        roster.metrics.coveragePct === 100,
        `Size ${n}: 100% profession coverage`
      );
      check(
        roster.assignments.every((a) => Boolean(PROFESSION_CATALOG[a.profession]) && a.fitScore > 0),
        `Size ${n}: every assignment references a valid profession with positive fit score`
      );
      if (n >= 14) {
        check(
          roster.metrics.distinctProfessions === 14,
          `Size ${n}: covers all 14 distinct living professions (got ${roster.metrics.distinctProfessions})`
        );
      } else {
        check(
          roster.metrics.distinctProfessions === n,
          `Size ${n}: maximizes distinct profession coverage (${roster.metrics.distinctProfessions}/${n})`
        );
      }
    }

    // Skill-matching quality & bottleneck overrides
    const mixedRoster = assignColonyProfessions(makeColonistPool(8), {
      captivesCount: 6,
      woundedCount: 2,
      foodShortage: true,
      oreShortage: true,
    });
    check(
      mixedRoster.metrics.guardCount >= 2,
      `Captives bottleneck (6 captives) assigns >= 2 guards (got ${mixedRoster.metrics.guardCount})`
    );
    check(
      mixedRoster.metrics.requiredGuardsForCaptives === 2,
      'Required guards for 6 captives === 2'
    );
    check(
      mixedRoster.countsByProfession.doctor >= 1,
      'Wounded bottleneck assigns at least 1 Doctor'
    );
    check(
      mixedRoster.countsByProfession.farmer >= 1 && mixedRoster.countsByProfession.chef >= 1,
      'Food shortage bottleneck assigns Farmer and Chef'
    );
    check(
      mixedRoster.countsByProfession.miner >= 1,
      'Ore shortage bottleneck assigns Miner'
    );
    check(
      mixedRoster.byColonistId['col_04']?.profession === 'doctor',
      'Medical specialist (col_04, medical=12) matched to Doctor'
    );
    check(
      mixedRoster.byColonistId['col_05']?.profession === 'guard',
      'Combat specialist (col_05, shooting=12) matched to Guard'
    );

    // Ineligible colonists (youth, captive, downed, dead) separated cleanly; 100% adult coverage holds
    const withIneligible: ProfessionColonistInput[] = [
      ...makeColonistPool(4),
      { id: 'youth_01', name: 'Pip', skills: { growing: 4 }, isYouth: true, age: 12 },
      { id: 'captive_01', name: 'Raider Jax', skills: { mining: 9 }, isCaptive: true, age: 29 },
      { id: 'downed_01', name: 'Injured Mara', skills: { cooking: 8 }, downed: true, age: 25 },
      { id: 'dead_01', name: 'Fallen Cole', skills: { shooting: 10 }, dead: true, age: 38 },
    ];
    const filteredRoster = assignColonyProfessions(withIneligible, { captivesCount: 1 });
    check(filteredRoster.metrics.capableAdults === 4, 'Only 4 capable free adults counted');
    check(filteredRoster.metrics.assignedAdults === 4, 'All 4 capable adults assigned');
    check(filteredRoster.metrics.unassignedAdults === 0, 'Zero unassigned capable adults');
    check(filteredRoster.ineligible.length === 4, '4 ineligible colonists categorized cleanly');
    check(filteredRoster.countsByProfession.guard >= 1, '1 captive still triggers >= 1 guard');

    // Determinism across input array permutations
    const forward = makeColonistPool(12);
    const reversed = [...forward].reverse();
    const rA = assignColonyProfessions(forward, { captivesCount: 3, activeResearch: true });
    const rB = assignColonyProfessions(reversed, { captivesCount: 3, activeResearch: true });
    check(
      JSON.stringify(rA) === JSON.stringify(rB),
      'assignColonyProfessions is 100% deterministic regardless of input ordering'
    );
  }

  // =========================================================================
  // 3. Norland Domestic Wage Circulation & Exact Silver Conservation
  // =========================================================================
  {
    const econ = createInitialDomesticEconomyState(250, 12);
    const startingSilver = getTotalCirculatingSilver(econ);
    check(startingSilver === 250, 'Initial circulating silver equals treasury (250)');

    const stock: DomesticStock = { meal: 60, ale: 30, cloth: 20, medicine: 15 };
    const marketColonists: MarketColonistInput[] = [
      { id: 'c1', name: 'Aria', profession: 'farmer', mood: 80, rest: 80, apparelCondition: 90 },
      { id: 'c2', name: 'Bram', profession: 'builder', mood: 55, rest: 50, apparelCondition: 85 }, // wants meal + ale
      { id: 'c3', name: 'Cora', profession: 'chef', mood: 75, rest: 75, apparelCondition: 30 }, // wants meal + cloth
      { id: 'c4', name: 'Dax', profession: 'doctor', mood: 50, rest: 40, apparelCondition: 25, needsMedicine: true }, // wants meal + med + ale + cloth
      { id: 'c5', name: 'Eli', profession: 'guard', mood: 78, rest: 82, apparelCondition: 95 },
      { id: 'cap1', name: 'Captive Fen', isCaptive: true, mood: 35, rest: 40 }, // unpaid captive
    ];

    for (let day = 1; day <= 5; day++) {
      const stockBefore: DomesticStock = { ...stock };
      const treasuryBefore = econ.treasurySilver;
      const walletSumBefore = getTotalCirculatingSilver(econ) - treasuryBefore;

      const res = stepDailyWageAndMarketCycle(econ, marketColonists, stock, DEFAULT_EXTERNAL_BASE_PRICES);

      const treasuryAfter = econ.treasurySilver;
      const walletSumAfter = getTotalCirculatingSilver(econ) - treasuryAfter;

      check(
        res.workingColonistsCount === 5,
        `Day ${day}: 5 free working colonists processed (captive excluded from wages)`
      );
      check(
        econ.wallets['cap1'] === undefined,
        `Day ${day}: captive receives 0 Silver and has no wallet`
      );
      check(
        res.wagesPaid === 5 * econ.dailyWageSilver,
        `Day ${day}: wagesPaid equals 5 * dailyWageSilver (${res.wagesPaid})`
      );
      check(
        res.silverConserved && res.silverBefore === startingSilver && res.silverAfter === startingSilver,
        `Day ${day}: exact Silver conservation (${res.silverBefore} -> ${res.silverAfter})`
      );
      check(
        treasuryAfter - treasuryBefore === res.marketRevenue - res.wagesPaid,
        `Day ${day}: treasury delta matches marketRevenue - wagesPaid`
      );
      check(
        walletSumAfter - walletSumBefore === res.wagesPaid - res.marketRevenue,
        `Day ${day}: aggregate wallet delta matches wagesPaid - marketRevenue`
      );
      check(
        res.goodsBought > 0 && res.marketRevenue > 0,
        `Day ${day}: active domestic market purchases occurred`
      );
      for (const good of ALL_DOMESTIC_GOODS) {
        const expectedConsumed = res.goodsBoughtByType[good] + res.smuggledByGood[good];
        check(
          stockBefore[good] - stock[good] === expectedConsumed,
          `Day ${day}: real ${good} stock decremented by exact purchased+smuggled units (${expectedConsumed})`
        );
      }
      check(
        res.pricedOutCount === 0 && !res.unrestWarning,
        `Day ${day}: fair wages/prices avoid priced-out unrest`
      );
    }

    // Verify stressed worker bought ale, tattered worker bought cloth, ill worker bought medicine over 5 days
    check(stock.meal < 60, 'Real meal stockpile consumed by domestic market shopping');
    check(stock.ale < 30, 'Stressed/tired workers purchased ale from real stock');
    check(stock.cloth < 20, 'Tattered workers purchased cloth from real stock');
    check(stock.medicine < 15, 'Ill worker purchased medicine from real stock');
  }

  // =========================================================================
  // 4. Dry Treasury -> Unpaid Wage Mood Hit + Exact Conservation
  // =========================================================================
  {
    const dryEcon = createInitialDomesticEconomyState(15, 10); // Enough for 1.5 workers out of 3
    const dryStock: DomesticStock = { meal: 10, ale: 10, cloth: 10, medicine: 10 };
    const workers: MarketColonistInput[] = [
      { id: 'w1', name: 'W1', mood: 75, rest: 80 },
      { id: 'w2', name: 'W2', mood: 75, rest: 80 },
      { id: 'w3', name: 'W3', mood: 75, rest: 80 },
    ];
    const res = stepDailyWageAndMarketCycle(dryEcon, workers, dryStock);
    check(res.silverConserved && res.silverAfter === 15, 'Dry treasury still conserves Silver strictly (15 Ag)');
    check(dryEcon.treasurySilver >= 0, 'Treasury never goes negative');
    check(res.wagesPaid === 15, 'Treasury paid out all available 15 Ag without creating phantom Silver');
    check(res.unpaidWorkersCount === 2, `2 workers partially/fully unpaid (got ${res.unpaidWorkersCount})`);
    check(
      res.outcomes.filter((o) => o.unpaidWage && o.moodReasons.includes('unpaid_wage')).length === 2,
      'Unpaid workers receive unpaid_wage mood hit'
    );
    check(res.unrestWarning === true, 'Dry treasury triggers unrest warning');
  }

  // =========================================================================
  // 5. Wage/Price Policy Clamping & Priced-Out Detection (Price > Wage)
  // =========================================================================
  {
    const econ = createInitialDomesticEconomyState(200, 10);

    const lowClamp = setDailyWage(econ, -4);
    check(lowClamp.dailyWageSilver === MIN_DAILY_WAGE && lowClamp.clamped, 'Wage clamps cleanly at floor (2 Ag)');
    const highClamp = setDailyWage(econ, 99);
    check(highClamp.dailyWageSilver === MAX_DAILY_WAGE && highClamp.clamped, 'Wage clamps cleanly at ceiling (25 Ag)');

    const wageRes = setDailyWage(econ, 6);
    const priceRes = setDomesticPrice(econ, 'meal', 11, DEFAULT_EXTERNAL_BASE_PRICES);
    check(priceRes.pricedOutRisk === true, 'setDomesticPrice flags pricedOutRisk when meal > wage');
    check(wageRes.dailyWageSilver === 6 && econ.marketPrices.meal === 11, 'Wage 6 Ag < meal price 11 Ag');

    const stock: DomesticStock = { meal: 20, ale: 10, cloth: 10, medicine: 10 };
    const citizens: MarketColonistInput[] = [
      { id: 'p1', name: 'P1', mood: 75, rest: 80 },
      { id: 'p2', name: 'P2', mood: 75, rest: 80 },
      { id: 'p3', name: 'P3', mood: 75, rest: 80 },
      { id: 'p4', name: 'P4', mood: 75, rest: 80 },
    ];
    const res = stepDailyWageAndMarketCycle(econ, citizens, stock, DEFAULT_EXTERNAL_BASE_PRICES);
    check(res.pricedOutCount === 4, `All 4 citizens priced out of meals (got ${res.pricedOutCount})`);
    check(res.missedPurchases >= 4, 'Missed purchases records every unaffordable meal');
    check(res.unrestWarning === true && Boolean(res.unrestReason), 'Priced-out citizens trigger unrest warning');
    check(
      res.outcomes.every((o) => o.pricedOut && o.moodDelta <= -10 && o.moodReasons.includes('priced_out_meal')),
      'Every priced-out citizen logs mood penalty <= -10'
    );
    check(stock.meal === 20, 'Zero meals consumed when citizens cannot afford price');
    check(res.silverConserved && res.silverAfter === 200, 'Exact Silver conservation holds during priced-out day');
  }

  // =========================================================================
  // 6. External Speculation Risk (< 60% of External Base Price)
  // =========================================================================
  {
    const econ = createInitialDomesticEconomyState(200, 10);
    // Meal external base is 11 -> 60% is 6.6 -> setting meal = 4 (36%) triggers strong speculation
    // Ale external base is 10 -> 60% is 6.0 -> setting ale = 4 (40%) triggers strong speculation
    const mealPolicy = setDomesticPrice(econ, 'meal', 4, DEFAULT_EXTERNAL_BASE_PRICES);
    const alePolicy = setDomesticPrice(econ, 'ale', 4, DEFAULT_EXTERNAL_BASE_PRICES);
    check(mealPolicy.speculationRisk === true && Boolean(mealPolicy.warning), 'Underpriced meal (< 60%) warns of speculation');
    check(alePolicy.speculationRisk === true && Boolean(alePolicy.warning), 'Underpriced ale (< 60%) warns of speculation');

    const stock: DomesticStock = { meal: 30, ale: 30, cloth: 15, medicine: 15 };
    const workers: MarketColonistInput[] = [
      { id: 's1', name: 'S1', mood: 80, rest: 80 },
      { id: 's2', name: 'S2', mood: 80, rest: 80 },
    ];

    const day1 = stepDailyWageAndMarketCycle(econ, workers, stock, DEFAULT_EXTERNAL_BASE_PRICES);
    check(day1.speculationAlert === true, 'Day 1 fires speculationAlert');
    check(day1.underpricedGoods.length === 2, 'Both underpriced goods (meal & ale) detected');
    check(day1.externalSpeculationPressure > 0, `Speculation pressure rose (${day1.externalSpeculationPressure})`);
    check(day1.smuggledUnits > 0, `Smugglers/outsiders drained cheap domestic goods (${day1.smuggledUnits} units)`);
    check(day1.silverConserved, 'Silver remains strictly conserved even during smuggler stock drain');

    const day2 = stepDailyWageAndMarketCycle(econ, workers, stock, DEFAULT_EXTERNAL_BASE_PRICES);
    check(
      day2.externalSpeculationPressure > day1.externalSpeculationPressure,
      `Continued underpricing escalates speculation pressure (${day1.externalSpeculationPressure} -> ${day2.externalSpeculationPressure})`
    );
    check(day2.smuggledUnits > 0, 'Smugglers continue draining underpriced stock until prices are raised');

    // Raise prices back above 60% threshold -> speculation pressure recedes
    const fixedMeal = setDomesticPrice(econ, 'meal', 8, DEFAULT_EXTERNAL_BASE_PRICES);
    const fixedAle = setDomesticPrice(econ, 'ale', 7, DEFAULT_EXTERNAL_BASE_PRICES);
    check(!fixedMeal.speculationRisk && !fixedAle.speculationRisk, 'Fair prices (>= 60%) clear policy speculationRisk');

    const pressurePeak = econ.externalSpeculationPressure;
    const cool1 = stepDailyWageAndMarketCycle(econ, workers, stock, DEFAULT_EXTERNAL_BASE_PRICES);
    check(
      cool1.underpricedGoods.length === 0 && cool1.smuggledUnits === 0,
      'Raising domestic prices stops smuggling immediately'
    );
    check(
      cool1.externalSpeculationPressure < pressurePeak,
      `Speculation pressure cools down (${pressurePeak} -> ${cool1.externalSpeculationPressure})`
    );
  }

  // =========================================================================
  // 7. Commodity Market Cap Crash (1.0 -> <= 0.45 on Flood) + Daily Recovery
  // =========================================================================
  {
    const econ = createInitialDomesticEconomyState(150, 10);

    // Low volume starts at 1.0 across all 8 commodities
    for (const c of ALL_MARKET_COMMODITIES) {
      check(
        getSaturatedExportMultiplier(econ, c) === 1.0,
        `Fresh commodity ${c} starts at 1.0 export multiplier`
      );
    }

    // Small low-volume export stays at 1.0
    const tinySale = recordCommodityExportSale(econ, 'wood', 10);
    check(
      tinySale.newMultiplier === 1.0 && getSaturatedExportMultiplier(econ, 'wood') === 1.0,
      'Low-volume wood sale retains 1.0 export multiplier'
    );

    // Flood wood market -> saturation hits 0.70, multiplier crashes to 0.38 (<= 0.45)
    const floodSale = recordCommodityExportSale(econ, 'wood', COMMODITY_MARKET_CAP_UNITS.wood);
    check(
      floodSale.newSaturation === MAX_MARKET_SATURATION,
      `Flooding wood hits max saturation cap (${floodSale.newSaturation})`
    );
    check(
      floodSale.newMultiplier === MIN_SATURATED_EXPORT_MULTIPLIER && floodSale.newMultiplier <= 0.45,
      `Flooded wood multiplier crashes from 1.0 down to ${floodSale.newMultiplier} (<= 0.45)`
    );
    check(
      getSaturatedExportMultiplier(econ, 'steel') === 1.0,
      'Flooding wood does not crash unrelated steel market (encourages diversification)'
    );

    // Zero-arbitrage check: export unit yield <= 0.72 * base < 1.35 * base buy price
    const woodBase = DEFAULT_MARKET_COMMODITY_BASE_PRICES.wood;
    const maxExportUnitPrice = woodBase * EXPORT_BASE_SELL_FACTOR * 1.0;
    const minImportUnitPrice = woodBase * 1.35;
    check(maxExportUnitPrice < minImportUnitPrice, 'Zero same-trader buy/sell arbitrage');

    // Split-sale exploit test: 12 batches of 10 wood saturates identically to 1 dump of 120 wood
    const splitEcon = createInitialDomesticEconomyState(150, 10);
    const bulkEcon = createInitialDomesticEconomyState(150, 10);
    for (let i = 0; i < 12; i++) {
      recordCommodityExportSale(splitEcon, 'wood', 10);
    }
    recordCommodityExportSale(bulkEcon, 'wood', 120);
    check(
      Math.abs(splitEcon.marketCapSaturation.wood - bulkEcon.marketCapSaturation.wood) < 0.001,
      'Splitting sales cannot bypass Commodity Market Cap saturation'
    );

    // Daily recovery: 12% saturation per day rebounds multiplier smoothly back to 1.0
    const multAtFlood = getSaturatedExportMultiplier(econ, 'wood');
    const decay1 = decayMarketSaturationDaily(econ, 1);
    check(
      Math.abs(decay1.previousSaturation.wood - decay1.newSaturation.wood - DAILY_SATURATION_RECOVERY) < 0.0001,
      `1 day decay recovers exactly 12% saturation (${decay1.previousSaturation.wood} -> ${decay1.newSaturation.wood})`
    );
    const multAfter1Day = getSaturatedExportMultiplier(econ, 'wood');
    check(
      multAfter1Day > multAtFlood,
      `Multiplier rebounds after 1 day recovery (${multAtFlood} -> ${multAfter1Day})`
    );

    decayMarketSaturationDaily(econ, 5);
    check(
      econ.marketCapSaturation.wood === 0 && getSaturatedExportMultiplier(econ, 'wood') === 1.0,
      'Regional demand fully rebounds to 1.0 after 6 days of recovery'
    );
  }

  // =========================================================================
  // 8. Extended-Shift Unpaid Captive Labor (06:00-21:00) & Guard Requirement
  // =========================================================================
  {
    check(
      DEFAULT_CAPTIVE_LABOR_CONFIG.shiftStartHour === 6 &&
        DEFAULT_CAPTIVE_LABOR_CONFIG.shiftEndHour === 21 &&
        DEFAULT_CAPTIVE_LABOR_CONFIG.normalWorkerEndHour === 18 &&
        DEFAULT_CAPTIVE_LABOR_CONFIG.unpaid === true,
      'CaptiveLaborConfig matches 06:00-21:00 extended unpaid shift vs 06:00-18:00 normal'
    );

    // Verify hourly shift windows
    check(isHourInCaptiveShift(6) && isHourInCaptiveShift(20) && !isHourInCaptiveShift(21), 'Captive shift active 06:00-20:59');
    check(isHourInNormalWorkerShift(6) && isHourInNormalWorkerShift(17) && !isHourInNormalWorkerShift(18), 'Normal worker shift active 06:00-17:59');
    check(!isExtendedCaptiveOvertimeHour(17) && isExtendedCaptiveOvertimeHour(18) && isExtendedCaptiveOvertimeHour(20) && !isExtendedCaptiveOvertimeHour(21), 'Captive overtime covers 18:00-20:59');

    // Well-guarded: 6 captives, 2 guards (>= 1 guard per 3 captives)
    const guarded = evaluateCaptiveLaborDay(6, 2, 55);
    check(guarded.captiveShiftHours === 15, 'Captives work 15 hours/day');
    check(guarded.normalWorkerShiftHours === 12, 'Normal workers work 12 hours/day');
    check(guarded.outputMultiplierVsNormal === 1.25 && guarded.extraOutputPct === 25, 'Captives yield +25% output (1.25x)');
    check(guarded.wageCostSilver === 0 && guarded.unpaid === true, 'Captive labor costs 0 Silver');
    check(guarded.requiredGuardsCount === 2 && guarded.guardRatio === 1, '6 captives require 2 guards (ratio 1.0)');
    check(!guarded.underGuarded && guarded.underGuardSurgePct === 0, 'Properly guarded captives have zero under-guard surge');
    check(!guarded.revoltTriggered && guarded.eventTriggered === 'none', 'Well-guarded shift stays stable');

    // Under-guarded: 6 captives, 1 guard (guardRatio = 0.5 < 1)
    const underGuarded = evaluateCaptiveLaborDay(6, 1, 50);
    check(underGuarded.underGuarded === true && underGuarded.guardRatio === 0.5, '6 captives / 1 guard => underGuarded (ratio 0.5)');
    check(
      underGuarded.underGuardSurgePct >= 35 && underGuarded.underGuardSurgePct <= 85,
      `Under-guarded surge lies in +35%..+85% band (got +${underGuarded.underGuardSurgePct}%)`
    );
    check(
      underGuarded.revoltRiskPct >= guarded.revoltRiskPct + 35,
      `Revolt risk surges steeply (${guarded.revoltRiskPct}% -> ${underGuarded.revoltRiskPct}%)`
    );
    check(
      underGuarded.revoltTriggered &&
        (underGuarded.eventTriggered === 'escape_attempt' ||
          underGuarded.eventTriggered === 'armed_rebellion'),
      `Under-guarded shift triggers escape/rebellion event (${underGuarded.eventTriggered})`
    );

    // Unguarded & low morale: 6 captives, 0 guards, morale 20 -> armed rebellion
    const unguarded = evaluateCaptiveLaborDay(6, 0, 20);
    check(
      unguarded.underGuardSurgePct >= 75 && unguarded.underGuardSurgePct <= 85,
      `Unguarded low-morale surge approaches +85% cap (got +${unguarded.underGuardSurgePct}%)`
    );
    check(
      unguarded.revoltRiskPct >= 85 && unguarded.eventTriggered === 'armed_rebellion',
      `Unguarded captives trigger armed_rebellion (${unguarded.revoltRiskPct}%)`
    );

    // Zero captives edge case
    const noCaptives = evaluateCaptiveLaborDay(0, 1, 50);
    check(
      noCaptives.revoltRiskPct === 0 && !noCaptives.underGuarded && noCaptives.eventTriggered === 'none',
      'Zero captives yields zero revolt risk'
    );
  }

  // =========================================================================
  // 9. Zero Math.random(), Full Determinism & Compact < 4 KB Serialization
  // =========================================================================
  {
    const here = dirname(fileURLToPath(import.meta.url));
    const modulePath = resolve(process.cwd(), 'src/game/systems/livingJobsMarket.ts');
    const sourceCode = readFileSync(modulePath, 'utf8');
    check(
      !/Math\.random/.test(sourceCode),
      'livingJobsMarket.ts contains zero occurrences of Math.random()'
    );

    // Run two full independent 15-colonist multi-day simulations and verify identical state
    const runSim = () => {
      const econ = createInitialDomesticEconomyState(500, 11);
      const stock: DomesticStock = { meal: 120, ale: 50, cloth: 40, medicine: 30 };
      const crew: MarketColonistInput[] = makeColonistPool(15).map((c, idx) => ({
        id: c.id,
        name: c.name,
        mood: idx % 3 === 0 ? 55 : 78,
        rest: idx % 4 === 0 ? 45 : 80,
        apparelCondition: idx % 5 === 0 ? 30 : 90,
        needsMedicine: idx === 2,
      }));
      setDomesticPrice(econ, 'ale', 5, DEFAULT_EXTERNAL_BASE_PRICES);
      for (let d = 0; d < 4; d++) {
        stepDailyWageAndMarketCycle(econ, crew, stock, DEFAULT_EXTERNAL_BASE_PRICES);
        recordCommodityExportSale(econ, 'wood', 35);
        recordCommodityExportSale(econ, 'sculpture', 2);
        decayMarketSaturationDaily(econ, 1);
      }
      return econ;
    };

    const simA = runSim();
    const simB = runSim();
    const serializedA = serializeDomesticEconomyState(simA);
    const serializedB = serializeDomesticEconomyState(simB);
    check(serializedA === serializedB, 'Two independent full runs produce byte-identical serialized state');

    const saveBytes = measureEconomySaveBytes(simA);
    check(
      saveBytes > 0 && saveBytes < MAX_ECONOMY_SAVE_BYTES,
      `15-colonist compact save is strictly < 4 KB (${saveBytes} bytes < ${MAX_ECONOMY_SAVE_BYTES})`
    );

    // Full round-trip fidelity
    const restored = deserializeDomesticEconomyState(serializedA);
    check(
      JSON.stringify(restored) === JSON.stringify(simA),
      'Compact serialize -> deserialize round-trips DomesticEconomyState with 100% fidelity'
    );
    check(
      getTotalCirculatingSilver(restored) === getTotalCirculatingSilver(simA),
      'Total circulating Silver preserved identically across save/load round-trip'
    );

    // Resilient fallback on corrupted payload
    const badRestore = deserializeDomesticEconomyState('{not-valid-json');
    check(
      badRestore.dailyWageSilver >= MIN_DAILY_WAGE && badRestore.dailyWageSilver <= MAX_DAILY_WAGE,
      'Corrupted JSON falls back cleanly to valid DomesticEconomyState'
    );
  }

  const passed = failures.length === 0;
  const summary = passed
    ? `Wave 32 Living Jobs & Norland Market tests PASSED (${assertions} assertions, 0 failures).`
    : `Wave 32 Living Jobs & Norland Market tests FAILED (${failures.length}/${assertions} failed): ${failures.slice(0, 5).join('; ')}`;

  return { passed, assertions, summary };
}
