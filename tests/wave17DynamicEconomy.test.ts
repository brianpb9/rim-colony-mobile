import { BASE_UNIT_PRICES, DEFAULT_TRADER_STOCK, TRADE_OFFERS, type TradeOffer } from '../src/game/constants';
import { executeTrade } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { evaluateMarketOpportunitySummary } from '../src/game/production/supplyLogistics15';
import { runWithClock } from '../src/game/simulation';
import { exportCurrentProgress } from '../src/game/storage';
import type { GameState, ResourceType, SeasonType } from '../src/game/types';
import {
  ARTISAN_CONTRACT_TEMPLATES,
  fulfillArtisanContract,
  generateArtisanContract,
  getArtisanContractInventoryCount,
  getCommodityEffectiveQuotes,
  getOfferEffectivePrice,
  getOpenArtisanContracts,
  getRegionalMarketModifiers,
  REGIONAL_MARKET_COMMODITIES,
  REGIONAL_MARKET_EVENTS,
  stepLivingWorldDay,
  stepRegionalMarketCycle,
  type RegionalMarketCommodity,
} from '../src/game/world/livingWorld';

function makeColony(seed: number, name = 'Market Watch'): GameState {
  const s = runWithClock({ rng: seed, sequence: 17, remainder: 0 }, () =>
    createInitialGameState(
      name,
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
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  for (const p of s.pawns) {
    p.dead = false;
    p.downed = false;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.food = 90;
    p.rest = 90;
    p.mood = 80;
    p.awayOnExpeditionId = undefined;
    p.drafted = false;
    p.mentalBreakUntil = 0;
    p.job = { type: 'idle', label: 'Idle' };
  }
  s.defense = undefined;
  s.pendingRaidNegotiation = null;
  s.nextEventAt = 999999;
  return s;
}

const noopAlert = () => {};

function isCleanEnglish(text: string): boolean {
  return typeof text === 'string' && text.trim().length > 0 && !/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(text);
}

export function runWave17DynamicEconomyTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, label: string) => {
    if (!cond) {
      throw new Error(`[wave17DynamicEconomy] Assertion failed: ${label}`);
    }
    assertions += 1;
  };

  // =========================================================================
  // 1. Deterministic Regional Supply/Demand Market Shifts (5-7 day cycles)
  // =========================================================================
  {
    const a = makeColony(17301, 'Frontier Post A');
    const b = makeColony(17301, 'Frontier Post B');

    const seenEventsA: string[] = [];
    const seenEventsB: string[] = [];
    const cycleDurations: number[] = [];

    for (let day = 1; day <= 30; day++) {
      a.day = day;
      b.day = day;
      const stepA = stepRegionalMarketCycle(a);
      const stepB = stepRegionalMarketCycle(b);

      check(
        stepA.rotated === stepB.rotated &&
          stepA.market.eventId === stepB.market.eventId &&
          stepA.market.headline === stepB.market.headline &&
          stepA.market.expiresDay === stepB.market.expiresDay,
        `Day ${day}: Regional market cycle is 100% deterministic for same mapSeed`
      );
      check(
        isCleanEnglish(stepA.market.headline) && stepA.market.headline.startsWith('Regional Market: '),
        `Day ${day}: Crisp 100% English market headline (${stepA.market.headline})`
      );

      if (stepA.rotated) {
        const dur = stepA.market.expiresDay - stepA.market.startedDay;
        cycleDurations.push(dur);
        check(
          dur >= 5 && dur <= 7,
          `Day ${day}: Regional market cycle lasts 5-7 days (got ${dur})`
        );
        seenEventsA.push(stepA.market.eventId);
        seenEventsB.push(stepB.market.eventId);
      }

      // Same-day idempotency check
      const newsCountBefore = a.worldNews?.length ?? 0;
      const repeat = stepRegionalMarketCycle(a);
      check(
        !repeat.rotated &&
          repeat.market.eventId === stepA.market.eventId &&
          (a.worldNews?.length ?? 0) === newsCountBefore,
        `Day ${day}: Same-day stepRegionalMarketCycle is strictly idempotent`
      );
    }

    check(
      seenEventsA.length >= 4 && seenEventsA.length <= 7,
      `30-day span triggers 4-7 regional market shifts (got ${seenEventsA.length})`
    );
    check(
      new Set(seenEventsA).size >= 3,
      `30-day span rotates across multiple distinct regional market events (${Array.from(new Set(seenEventsA)).join(', ')})`
    );

    // Verify all signature named frontier/seasonal events and exact modifier values
    const probe = makeColony(17302, 'Event Probe');
    const expectedSignatures: Array<{
      eventId: (typeof REGIONAL_MARKET_EVENTS)[number]['id'];
      commodity: RegionalMarketCommodity;
      mult: number;
      headlinePart: string;
    }> = [
      {
        eventId: 'winter_hearth_fuel_crunch',
        commodity: 'wood',
        mult: 1.25,
        headlinePart: 'Winter Hearth Fuel Crunch (Wood +25%)',
      },
      {
        eventId: 'spring_timber_glut',
        commodity: 'wood',
        mult: 0.85,
        headlinePart: 'Spring Timber Glut (Wood -15%)',
      },
      {
        eventId: 'iron_frontier_shortage',
        commodity: 'steel',
        mult: 1.3,
        headlinePart: 'Iron Frontier Shortage (Steel +30%)',
      },
      {
        eventId: 'bountiful_harvest',
        commodity: 'meal',
        mult: 0.85,
        headlinePart: 'Bountiful Harvest (Meals/Raw Food -15%)',
      },
      {
        eventId: 'outbreak_medicine_surge',
        commodity: 'medicine',
        mult: 1.25,
        headlinePart: 'Outbreak Medicine Surge (Medicine +25%)',
      },
    ];

    for (const sig of expectedSignatures) {
      const res = stepRegionalMarketCycle(probe, { eventId: sig.eventId });
      check(
        res.market.effectiveMultipliers[sig.commodity] === sig.mult,
        `${sig.eventId}: ${sig.commodity} multiplier is ${sig.mult} (got ${res.market.effectiveMultipliers[sig.commodity]})`
      );
      check(
        res.market.headline.includes(sig.headlinePart),
        `${sig.eventId}: headline includes "${sig.headlinePart}"`
      );
      check(
        probe.marketMultipliers?.[sig.commodity] === sig.mult,
        `${sig.eventId}: synced into state.marketMultipliers`
      );
    }
  }

  // =========================================================================
  // 2. EXHAUSTIVE Anti-Arbitrage Sweep: ALL Seasons x ALL Cycles x ALL Goods x ALL Bundles
  // =========================================================================
  {
    const seasons: SeasonType[] = ['spring', 'summer', 'autumn', 'winter'];
    const bundleSizes = [1, 2, 3, 5, 6, 10, 20, 35, 40, 100];
    const sweepState = makeColony(17303, 'Zero Arbitrage Lab');
    let sweepChecks = 0;

    for (const season of seasons) {
      sweepState.season = season;
      for (const evt of REGIONAL_MARKET_EVENTS) {
        stepRegionalMarketCycle(sweepState, { eventId: evt.id });
        const view = getRegionalMarketModifiers(sweepState);

        for (const commodity of REGIONAL_MARKET_COMMODITIES) {
          for (const qty of bundleSizes) {
            const q = getCommodityEffectiveQuotes(sweepState, commodity, qty);
            check(
              q.effectiveSellPrice < q.effectiveBuyPrice,
              `${season}/${evt.id}/${commodity}x${qty}: sell (${q.effectiveSellPrice}) < buy (${q.effectiveBuyPrice})`
            );
            check(
              q.spreadPct >= 20,
              `${season}/${evt.id}/${commodity}x${qty}: spread ${q.spreadPct}% >= 20%`
            );
            check(
              q.effectiveSellPrice - q.effectiveBuyPrice < 0,
              `${season}/${evt.id}/${commodity}x${qty}: round-trip net silver strictly negative`
            );
            sweepChecks += 1;
          }
        }

        // Live executeTrade round-trip (buy 5x6=30 meals, sell 6x5=30 meals -> net 0 meals, strictly negative silver)
        sweepState.trader = {
          available: true,
          leavesAt: 999999,
          name: 'Audit Caravan',
          factionId: 'starfarer_guild',
          stock: { ...DEFAULT_TRADER_STOCK, meal: 100 },
          traderSilver: 5000,
          visitId: `visit_${season}_${evt.id}`,
        };
        sweepState.resources.silver = 5000;
        sweepState.resources.meal = 20;
        const mealsStart = sweepState.resources.meal;
        const silverStart = sweepState.resources.silver;
        for (let i = 0; i < 5; i++) {
          check(executeTrade(sweepState, 'buy_meals'), `Live buy_meals #${i + 1} (${season}/${evt.id})`);
        }
        for (let i = 0; i < 6; i++) {
          check(executeTrade(sweepState, 'sell_meals'), `Live sell_meals #${i + 1} (${season}/${evt.id})`);
        }
        check(
          sweepState.resources.meal === mealsStart,
          `Live round-trip (${season}/${evt.id}) preserves exact meal count`
        );
        check(
          sweepState.resources.silver < silverStart,
          `Live round-trip (${season}/${evt.id}) yields strictly negative silver delta (${sweepState.resources.silver - silverStart}) at mult=${view.effectiveMultipliers.meal}`
        );
      }
    }

    // Extreme/malformed multiplier stress test across all commodities & bundle sizes
    const extremeMults = [-5, 0, 0.1, 0.5, 0.82, 0.85, 1.0, 1.25, 1.3, 2.5, 99, Number.NaN];
    for (const rawMult of extremeMults) {
      for (const commodity of REGIONAL_MARKET_COMMODITIES) {
        const multMap: Partial<Record<ResourceType, number>> = { [commodity]: rawMult };
        for (const qty of [1, 5, 40]) {
          const base = BASE_UNIT_PRICES[commodity];
          const buyOffer: TradeOffer = {
            id: `ext_buy_${commodity}_${qty}`,
            label: `Buy ${qty} ${commodity}`,
            side: 'buy',
            resource: commodity,
            quantity: qty,
            give: { type: 'silver', amount: Math.max(1, Math.ceil(qty * base * 1.35)) },
            receive: { type: commodity, amount: qty },
          };
          const sellOffer: TradeOffer = {
            id: `ext_sell_${commodity}_${qty}`,
            label: `Sell ${qty} ${commodity}`,
            side: 'sell',
            resource: commodity,
            quantity: qty,
            give: { type: commodity, amount: qty },
            receive: { type: 'silver', amount: Math.max(1, Math.floor(qty * base * 0.72)) },
          };
          const buyEff = getOfferEffectivePrice(buyOffer, multMap, sweepState);
          const sellEff = getOfferEffectivePrice(sellOffer, multMap, sweepState);
          const spread = (buyEff.giveAmount - sellEff.receiveAmount) / buyEff.giveAmount;
          check(
            sellEff.receiveAmount < buyEff.giveAmount && spread >= 0.2,
            `Extreme mult=${rawMult} ${commodity}x${qty}: sell ${sellEff.receiveAmount} < buy ${buyEff.giveAmount} (spread ${(spread * 100).toFixed(1)}%)`
          );
        }
      }
    }
    check(sweepChecks === 4 * 8 * 6 * 10, `Completed full 1920-point anti-arbitrage matrix (${sweepChecks})`);
  }

  // =========================================================================
  // 3. Artisan Guild Production Contracts: Conservation, Payouts, Anti-Double-Claim & <= 4 Cap
  // =========================================================================
  {
    const s = makeColony(17304, 'Artisan Guild Foundry');
    s.day = 5;
    s.artisanContracts = [];
    s.productionQueue = { serial: 2, flour: 0, picks: 0, tools: 0, orders: [] };
    s.weaponStash = { club: 1, bow: 0, pistol: 1 };

    // Verify all 6 templates: zero-arbitrage bounds + short failure + atomic fulfillment + no double-claim
    for (const tmpl of ARTISAN_CONTRACT_TEMPLATES) {
      s.artisanContracts = [];
      const contract = generateArtisanContract(s, {
        factionId: 'outlander_union',
        itemKey: tmpl.itemKey,
      });
      check(contract !== null, `Generated Artisan Guild contract for ${tmpl.itemKey}`);
      check(
        contract!.trustGain >= 6 && contract!.trustGain <= 10,
        `${tmpl.itemKey}: trust gain ${contract!.trustGain} within [+6..+10]`
      );

      // Zero-arbitrage check for resource contracts against lowest (0.82x) trader buy cost
      if (tmpl.inventoryKind === 'resource') {
        const resKey = tmpl.itemKey as RegionalMarketCommodity;
        const lowQuote = getCommodityEffectiveQuotes(s, resKey, tmpl.quantityRequired, { [resKey]: 0.82 });
        const normQuote = getCommodityEffectiveQuotes(s, resKey, tmpl.quantityRequired, { [resKey]: 1.0 });
        check(
          contract!.silverPayout < lowQuote.effectiveBuyPrice,
          `${tmpl.itemKey}: contract payout (${contract!.silverPayout}s) < lowest 0.82x buy price (${lowQuote.effectiveBuyPrice}s) -> zero buy-to-fulfill arbitrage`
        );
        check(
          contract!.silverPayout > normQuote.effectiveSellPrice,
          `${tmpl.itemKey}: contract payout (${contract!.silverPayout}s) > normal sell price (${normQuote.effectiveSellPrice}s) -> genuinely rewarding`
        );
      }

      // Set inventory strictly SHORT (required - 1) and prove failure mutates NOTHING
      const shortQty = Math.max(0, tmpl.quantityRequired - 1);
      if (tmpl.inventoryKind === 'resource') {
        s.resources[tmpl.itemKey as ResourceType] = shortQty;
      } else if (tmpl.inventoryKind === 'workshop') {
        s.productionQueue!.tools = shortQty;
      } else {
        s.weaponStash!.bow = shortQty;
      }

      const silverBeforeShort = s.resources.silver;
      const gwBeforeShort = s.factions!.find((f) => f.id === 'outlander_union')!.goodwill;
      const shortRes = fulfillArtisanContract(s, contract!.id);
      check(
        !shortRes.ok &&
          shortRes.reason === 'insufficient_inventory' &&
          shortRes.quantityDeducted === 0 &&
          shortRes.silverPaid === 0 &&
          shortRes.trustGain === 0,
        `${tmpl.itemKey}: short inventory fails cleanly with insufficient_inventory`
      );
      check(
        getArtisanContractInventoryCount(s, contract!) === shortQty &&
          s.resources.silver === silverBeforeShort &&
          s.factions!.find((f) => f.id === 'outlander_union')!.goodwill === gwBeforeShort &&
          contract!.status === 'open',
        `${tmpl.itemKey}: failed fulfillment leaves inventory, silver, goodwill, and status 100% untouched`
      );

      // Provide exact required + 3 buffer and fulfill atomically
      const stockBefore = tmpl.quantityRequired + 3;
      if (tmpl.inventoryKind === 'resource') {
        s.resources[tmpl.itemKey as ResourceType] = stockBefore;
      } else if (tmpl.inventoryKind === 'workshop') {
        s.productionQueue!.tools = stockBefore;
      } else {
        s.weaponStash!.bow = stockBefore;
      }
      const faction = s.factions!.find((f) => f.id === 'outlander_union')!;
      faction.goodwill = 15;
      const silverBefore = s.resources.silver;

      const okRes = fulfillArtisanContract(s, contract!.id);
      check(
        okRes.ok &&
          okRes.quantityDeducted === tmpl.quantityRequired &&
          okRes.silverPaid === tmpl.silverPayout &&
          okRes.trustGain === tmpl.trustGain,
        `${tmpl.itemKey}: atomic fulfillment succeeds with exact deduction, silver, and trust gain`
      );
      check(
        getArtisanContractInventoryCount(s, contract!) === 3,
        `${tmpl.itemKey}: exact real inventory deducted (${stockBefore} -> 3)`
      );
      check(
        s.resources.silver === silverBefore + tmpl.silverPayout,
        `${tmpl.itemKey}: exact Silver payout credited (+${tmpl.silverPayout})`
      );
      check(
        faction.goodwill === 15 + tmpl.trustGain,
        `${tmpl.itemKey}: faction goodwill increased (+${tmpl.trustGain})`
      );
      check(
        contract!.status === 'completed' && contract!.completedDay === s.day,
        `${tmpl.itemKey}: contract permanently marked completed`
      );

      // Double-claim prevention check
      const silverPostFirst = s.resources.silver;
      const gwPostFirst = faction.goodwill;
      const invPostFirst = getArtisanContractInventoryCount(s, contract!);
      const dupRes = fulfillArtisanContract(s, contract!.id);
      check(
        !dupRes.ok &&
          dupRes.reason === 'already_completed' &&
          dupRes.silverPaid === 0 &&
          dupRes.quantityDeducted === 0 &&
          s.resources.silver === silverPostFirst &&
          faction.goodwill === gwPostFirst &&
          getArtisanContractInventoryCount(s, contract!) === invPostFirst,
        `${tmpl.itemKey}: double-fulfillment permanently blocked with zero side effects`
      );
    }

    // Expired contract check
    s.artisanContracts = [];
    s.day = 6;
    const expContract = generateArtisanContract(s, { itemKey: 'wood', factionId: 'starfarer_guild' })!;
    s.resources.wood = 50;
    s.day = expContract.expiresDay + 1;
    const expSilverBefore = s.resources.silver;
    const expRes = fulfillArtisanContract(s, expContract.id);
    check(
      !expRes.ok &&
        expRes.reason === 'contract_expired' &&
        s.resources.wood === 50 &&
        s.resources.silver === expSilverBefore,
      'Expired Artisan Guild contract fails cleanly with zero inventory or silver mutation'
    );

    // Stored contract cap check (<= 4 across 12 generated/completed contracts)
    s.artisanContracts = [];
    s.day = 10;
    s.resources.wood = 500;
    s.resources.steel = 500;
    s.resources.meal = 200;
    s.resources.medicine = 100;
    s.productionQueue!.tools = 100;
    s.weaponStash!.bow = 40;

    for (let i = 0; i < 12; i++) {
      s.day = 10 + i;
      const c = generateArtisanContract(s);
      check(
        (s.artisanContracts?.length ?? 0) <= 4,
        `Iteration ${i + 1}: stored artisanContracts strictly capped <= 4 (got ${s.artisanContracts?.length})`
      );
      if (c && i % 2 === 0) {
        const res = fulfillArtisanContract(s, c.id);
        check(res.ok, `Iteration ${i + 1}: fulfilling ${c.itemKey} contract succeeds`);
        check(
          (s.artisanContracts?.length ?? 0) <= 4,
          `Iteration ${i + 1} post-fulfill: stored artisanContracts strictly capped <= 4`
        );
      }
    }
    check(
      getOpenArtisanContracts(s).length <= 4 && (s.artisanContracts?.length ?? 0) <= 4,
      'Final open and stored Artisan Guild contracts stay bounded <= 4'
    );
  }

  // =========================================================================
  // 4. Pure Helper evaluateMarketOpportunitySummary (Fresh + Mid-Game, Zero Mutations)
  // =========================================================================
  {
    // 4a. Fresh Day 1 state (uninitialized regionalMarket, artisanContracts, productionQueue, weaponStash)
    const fresh = makeColony(17305, 'Fresh Landing');
    fresh.day = 1;
    fresh.regionalMarket = undefined;
    fresh.artisanContracts = undefined;
    fresh.productionQueue = undefined;
    fresh.weaponStash = undefined;

    const freshSnapshotBefore = JSON.stringify(fresh);
    const freshSummary = evaluateMarketOpportunitySummary(fresh);
    const freshSnapshotAfter = JSON.stringify(fresh);

    check(
      freshSnapshotBefore === freshSnapshotAfter,
      'evaluateMarketOpportunitySummary performs ZERO mutations on fresh Day 1 state'
    );
    check(
      freshSummary.commodities.length === REGIONAL_MARKET_COMMODITIES.length &&
        freshSummary.openContracts.length === 0 &&
        freshSummary.readyContracts.length === 0,
      'Fresh state summary covers all 6 commodities cleanly with 0 open contracts'
    );
    check(
      isCleanEnglish(freshSummary.marketHeadline) &&
        isCleanEnglish(freshSummary.topAction) &&
        isCleanEnglish(freshSummary.summaryLine),
      'Fresh state summary outputs 100% English strings'
    );

    // 4b. Mid-game state with Iron Frontier Shortage (+30% Steel), surplus Steel & Wood,
    //     1 ready Meals contract, and 1 craftable Bows contract
    const mid = makeColony(17306, 'Prosperous Frontier');
    mid.day = 12;
    stepRegionalMarketCycle(mid, { eventId: 'iron_frontier_shortage' });
    mid.resources.steel = 120;
    mid.resources.wood = 140;
    mid.resources.meal = 30;
    mid.resources.raw_food = 25;
    mid.resources.stone = 60;
    mid.resources.medicine = 10;
    mid.weaponStash = { bow: 0, pistol: 1 };
    mid.artisanContracts = [];

    const readyMealContract = generateArtisanContract(mid, {
      factionId: 'outlander_union',
      itemKey: 'meal',
    })!;
    const craftBowContract = generateArtisanContract(mid, {
      factionId: 'starfarer_guild',
      itemKey: 'bow',
    })!;

    const midSnapshotBefore = JSON.stringify(mid);
    const midSummary = evaluateMarketOpportunitySummary(mid);
    const midSnapshotAfter = JSON.stringify(mid);

    check(
      midSnapshotBefore === midSnapshotAfter,
      'evaluateMarketOpportunitySummary performs ZERO mutations on mid-game state'
    );
    check(
      midSummary.marketEventName === 'Iron Frontier Shortage' &&
        midSummary.marketHeadline.includes('Steel +30%'),
      'Mid-game summary reflects active Iron Frontier Shortage (+30% Steel)'
    );
    check(
      midSummary.sellableSurpluses.length > 0 &&
        midSummary.sellableSurpluses[0].resource === 'steel' &&
        midSummary.sellableSurpluses[0].multiplier === 1.3 &&
        midSummary.sellableSurpluses[0].spreadPct >= 20,
      `Mid-game summary ranks Steel (+30%) as top sellable surplus (got ${midSummary.sellableSurpluses[0]?.resource})`
    );
    check(
      midSummary.readyContracts.some((c) => c.contractId === readyMealContract.id),
      'Mid-game summary identifies ready Meals Artisan contract'
    );
    check(
      midSummary.craftableContracts.some((c) => c.contractId === craftBowContract.id),
      'Mid-game summary identifies craftable Bows Artisan contract (sufficient wood to craft 2 bows)'
    );
    check(
      midSummary.topAction.includes('Deliver 6 Meals') &&
        isCleanEnglish(midSummary.topAction) &&
        isCleanEnglish(midSummary.summaryLine),
      `Mid-game topAction prioritizes ready contract in 100% English ("${midSummary.topAction}")`
    );
  }

  // =========================================================================
  // 5. Living World 24-Day Simulation + Compact Save Footprint (< 120 KB)
  // =========================================================================
  {
    const sim = makeColony(17307, 'Longwatch Trade Hub');
    sim.resources.wood = 180;
    sim.resources.steel = 120;
    sim.resources.meal = 80;
    sim.resources.medicine = 20;
    sim.productionQueue = { serial: 3, flour: 0, picks: 0, tools: 20, orders: [] };
    sim.weaponStash = { club: 1, bow: 6, pistol: 1 };

    let fulfilledCount = 0;
    for (let day = 2; day <= 24; day++) {
      sim.day = day;
      stepLivingWorldDay(sim, noopAlert);
      const open = getOpenArtisanContracts(sim);
      if (open.length > 0 && day % 6 === 0) {
        const res = fulfillArtisanContract(sim, open[0].id);
        if (res.ok) fulfilledCount += 1;
      }
      check(
        (sim.artisanContracts?.length ?? 0) <= 4,
        `Day ${day}: living world simulation keeps artisanContracts <= 4`
      );
      check(
        (sim.worldNews?.length ?? 0) <= 8,
        `Day ${day}: living world simulation keeps worldNews <= 8`
      );
    }

    check(fulfilledCount >= 1, `24-day living world simulation organically generated & fulfilled Artisan contracts (${fulfilledCount})`);
    check(Boolean(sim.regionalMarket), '24-day living world simulation maintains active regionalMarket');

    const exported = exportCurrentProgress(sim);
    const saveBytes = Buffer.byteLength(exported, 'utf8');
    check(
      saveBytes < 120 * 1024,
      `Serialized 24-day colony save stays strictly < 120 KB (actual ${(saveBytes / 1024).toFixed(1)} KB)`
    );

    const parsed = JSON.parse(exported) as { state?: GameState } & GameState;
    const savedState = parsed.state ?? parsed;
    check(
      Boolean(savedState.regionalMarket?.eventId) &&
        Array.isArray(savedState.artisanContracts) &&
        savedState.artisanContracts.length <= 4,
      'Regional market & Artisan Guild contracts round-trip cleanly in compact save payload'
    );
  }

  return {
    assertions,
    detail:
      'Deterministic 5-7d regional market shifts, 1920-point zero-arbitrage sweep (>=20% spread), atomic Artisan Guild contracts (<=4 cap), pure evaluateMarketOpportunitySummary, and <120KB save verified',
  };
}
