import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { markGridDirty } from '../src/game/colonyIndex';
import { BASE_UNIT_PRICES, SECONDS_PER_DAY, TRADE_OFFERS } from '../src/game/constants';
import { runWithClock } from '../src/game/simulation';
import { exportCurrentProgress } from '../src/game/storage';
import type { GameState } from '../src/game/types';
import {
  economyView,
  fulfillFactionCommission,
  generateFactionCommission,
  getActiveFactionCommissions,
  stepEconomy,
} from '../src/game/world/economy';
import {
  ensureDynamicHistfigsAndCorridors,
  ensureGeopoliticsLegacy17,
  getFactionFavorLedger,
  requestFactionFavor,
  respondToFactionDemand,
  stepDiplomaticDemandsDay,
  stepDynamicHistfigsDay,
} from '../src/game/world/geopoliticsLegacy17';
import {
  evaluateColonyInnCapacity,
  stepFrontierInnDay,
  stepLivingWorldDay,
} from '../src/game/world/livingWorld';

function makeColony(seed: number, name = 'Watchridge Frontier', extraColonists = 0): GameState {
  const s = runWithClock({ rng: seed, sequence: 10, remainder: 0 }, () =>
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
  const usedNames = new Set(s.pawns.map((p) => p.name));
  for (let i = 0; i < extraColonists; i++) {
    const col = createColonist(20.5 + i, 18.5, 5, 'pistol', usedNames);
    usedNames.add(col.name);
    s.pawns.push(col);
  }
  for (const p of s.pawns) {
    p.dead = false;
    p.downed = false;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.food = 90;
    p.rest = 90;
    p.mood = 80;
    p.awayOnExpeditionId = undefined;
  }
  // Clear pre-placed beds so tests control exact inn capacity
  for (const row of s.tiles) {
    for (const t of row) {
      if (t.structure?.type === 'bed') t.structure = null;
    }
  }
  markGridDirty(s);
  return s;
}

function addInnBedsAndHall(state: GameState, totalBeds: number): void {
  let placed = 0;
  for (let y = 10; y < 14 && placed < totalBeds; y++) {
    for (let x = 10; x < 20 && placed < totalBeds; x++) {
      const t = state.tiles[y]?.[x];
      if (!t || t.structure) continue;
      t.terrain = 'wood_floor';
      t.natural = 'none';
      t.structure = { type: 'bed', hp: 100, maxHp: 100 };
      placed += 1;
    }
  }
  const tableTile = state.tiles[15]?.[10];
  if (tableTile) {
    tableTile.terrain = 'wood_floor';
    tableTile.natural = 'none';
    tableTile.structure = { type: 'table', hp: 100, maxHp: 100 };
  }
  const fireTile = state.tiles[15]?.[11];
  if (fireTile) {
    fireTile.terrain = 'wood_floor';
    fireTile.natural = 'none';
    fireTile.structure = { type: 'campfire', hp: 100, maxHp: 100 };
  }
  for (let x = 15; x < 19; x++) {
    const g = state.tiles[15]?.[x];
    if (g && !g.structure) {
      g.terrain = 'grass';
      g.zone = 'grow';
    }
  }
  markGridDirty(state);
}

function advanceDay(state: GameState): void {
  state.day += 1;
  state.gameTime += SECONDS_PER_DAY;
  stepLivingWorldDay(state, () => {});
  stepEconomy(state);
}

export function runWave11LivingWorldTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, label: string) => {
    if (!cond) throw new Error(`[wave11LivingWorld] Assertion failed: ${label}`);
    assertions += 1;
  };

  // =========================================================================
  // 1. Organic Living Histfigs & World News Chronicle (Day 1 -> Day 14)
  // =========================================================================
  {
    const s = makeColony(11001, 'Chronicle Watch');
    Object.assign(s.resources, {
      wood: 120,
      steel: 80,
      stone: 100,
      raw_food: 40,
      meal: 50,
      medicine: 12,
      silver: 140,
    });

    const baselineCorridorMetrics = new Map<string, string>();
    let histfigDispatchesSeen = 0;
    for (let d = 2; d <= 14; d++) {
      advanceDay(s);
      if (d === 2) {
        const { corridors } = ensureDynamicHistfigsAndCorridors(s);
        for (const c of corridors) {
          baselineCorridorMetrics.set(
            c.corridorId,
            `${c.safetyScore}:${c.crimeIndex}:${c.priceIndexMultiplier}`
          );
        }
      }
      if ((s.worldNews ?? []).some((n) => n.includes('Frontier Dispatch') || n.includes('Frontier Wire'))) {
        histfigDispatchesSeen += 1;
      }
    }

    const geo = ensureGeopoliticsLegacy17(s);
    const histfigs = geo.histfigs ?? [];
    check(histfigs.length === 6, `Expected 6 living histfigs (got ${histfigs.length})`);
    check(
      histfigDispatchesSeen >= 1,
      'Organic stepDynamicHistfigsDay must emit real Frontier Dispatch entries into state.worldNews by Day 5-14'
    );
    check(
      (s.worldNews?.length ?? 0) > 0 && (s.worldNews?.length ?? 0) <= 14,
      `state.worldNews stays cleanly capped <= 14 (got ${s.worldNews?.length ?? 0})`
    );
    check(
      histfigs.every((h) => h.deeds.length <= 6),
      'Every histfig deeds log stays strictly bounded <= 6'
    );
    check(
      histfigs.some((h) => h.deeds.length >= 2),
      'At least one living histfig recorded new autonomous regional deeds by Day 14'
    );
    const anyCorridorMoved = geo.corridors.some((c) => {
      const before = baselineCorridorMetrics.get(c.corridorId);
      return before !== `${c.safetyScore}:${c.crimeIndex}:${c.priceIndexMultiplier}`;
    });
    check(anyCorridorMoved, 'Autonomous histfig moves shifted real corridor safety/crime/price metrics');

    // Strict same-day idempotency
    const newsCountBefore = s.worldNews?.length ?? 0;
    const dupStep = stepDynamicHistfigsDay(s);
    check(
      dupStep.agedCount === 0 && dupStep.autonomousEvents.length === 0,
      'stepDynamicHistfigsDay is strictly idempotent when called twice on the same world day'
    );
    check(
      (s.worldNews?.length ?? 0) === newsCountBefore,
      'Idempotent histfig tick does not duplicate worldNews entries'
    );
  }

  // =========================================================================
  // 2. Organic Bannerlord Commissions (Day 4+, ~5d cadence, Zero Arbitrage,
  //    Crafted Flour/Tools Fulfillment, Real +10 favorBalance)
  // =========================================================================
  {
    const s = makeColony(11002, 'Artisan Hollow');
    Object.assign(s.resources, {
      wood: 150,
      steel: 100,
      stone: 120,
      raw_food: 60,
      meal: 60,
      medicine: 16,
      silver: 150,
    });

    // Days 2-3: no organic commissions yet
    advanceDay(s); // Day 2
    advanceDay(s); // Day 3
    check(
      getActiveFactionCommissions(s).length === 0,
      'No organic faction commissions posted before Day 4'
    );

    // Day 4: first organic commission posted automatically!
    advanceDay(s); // Day 4
    const day4Active = getActiveFactionCommissions(s);
    check(
      day4Active.length === 1,
      `Day 4 organically posts 1 faction commission (got ${day4Active.length})`
    );
    check(
      (s.worldNews ?? []).some((n) => n.includes('[Commission]')),
      'Organic commission emits concise [Commission] dispatch into state.worldNews'
    );

    // Days 5-8: cadence holds (~5 days), no spam
    for (let d = 5; d <= 8; d++) {
      advanceDay(s);
      check(
        getActiveFactionCommissions(s).length === 1,
        `Day ${d} respects 5-day cadence without spamming commissions`
      );
    }

    // Day 9: second organic commission posted -> cap at 2 active
    advanceDay(s); // Day 9
    check(
      getActiveFactionCommissions(s).length === 2,
      `Day 9 organically posts a 2nd commission (got ${getActiveFactionCommissions(s).length})`
    );

    // Days 10-12: active count stays capped <= 2
    advanceDay(s); // Day 10
    check(
      getActiveFactionCommissions(s).length <= 2,
      'Organic commissions never exceed 2 active orders'
    );

    // Zero-arbitrage verification across all templates vs lowest possible 0.82x caravan/depot buy rates
    const minBuyUnitPrice: Record<string, number> = {
      wood: (Math.ceil(6 * BASE_UNIT_PRICES.wood * 1.4) + 3) / 6,
      stone: (Math.ceil(6 * BASE_UNIT_PRICES.stone * 1.4) + 3) / 6,
      steel: ((TRADE_OFFERS.find((o) => o.id === 'buy_steel')!.give.amount * 0.82) / 35),
      medicine: ((TRADE_OFFERS.find((o) => o.id === 'buy_meds')!.give.amount * 0.82) / 4),
      meal: ((TRADE_OFFERS.find((o) => o.id === 'buy_meals')!.give.amount * 0.82) / 6),
    };
    const arbProbe = makeColony(11003, 'Arbitrage Audit');
    arbProbe.day = 5;
    for (let i = 0; i < 5; i++) {
      arbProbe.day += 1;
      arbProbe.factionCommissions = [];
      const order = generateFactionCommission(arbProbe);
      check(order !== null, `Commission template ${i} generated`);
      const unitPayout = order!.rewardSilver / order!.amountRequired;
      const lowestBuy = minBuyUnitPrice[order!.deliverable];
      check(
        unitPayout < lowestBuy,
        `Zero arbitrage for ${order!.deliverable}: payout ${unitPayout.toFixed(2)}s < min buy ${lowestBuy.toFixed(2)}s`
      );
      if (order!.craftedAlternative) {
        const alt = order!.craftedAlternative;
        const altUnit = alt.rewardSilver / alt.amountRequired;
        check(
          altUnit <= 3.1 && alt.rewardSilver >= 10,
          `Zero arbitrage for crafted ${alt.good}: payout ${altUnit.toFixed(2)}s/unit`
        );
      }
    }

    // Fulfilling an organic commission deducts exact stock, pays silver, boosts goodwill, AND credits +10 favorBalance!
    const firstComm = getActiveFactionCommissions(s)[0]!;
    s.resources[firstComm.deliverable] = firstComm.amountRequired + 10;
    const silverPre = s.resources.silver;
    const favorPre = getFactionFavorLedger(s, firstComm.factionId).favorBalance;
    const gwPre = s.factions?.find((f) => f.id === firstComm.factionId)?.goodwill ?? 0;

    const fulf = fulfillFactionCommission(s, firstComm.id);
    check(fulf.ok && fulf.silverPaid === firstComm.rewardSilver, 'Fulfilling organic commission succeeds honestly');
    check(
      s.resources[firstComm.deliverable] === 10,
      'Fulfilling commission deducts exact deliverable quantity'
    );
    check(
      s.resources.silver === silverPre + firstComm.rewardSilver,
      'Fulfilling commission pays exact fair silver'
    );
    check(
      (s.factions?.find((f) => f.id === firstComm.factionId)?.goodwill ?? 0) === gwPre + firstComm.goodwillReward,
      'Fulfilling commission applies exact goodwill reward without double-counting'
    );
    check(
      getFactionFavorLedger(s, firstComm.factionId).favorBalance === favorPre + 10,
      `Fulfilling commission genuinely credits +10 favorBalance (got ${getFactionFavorLedger(s, firstComm.factionId).favorBalance - favorPre})`
    );
    check(economyView(s).version === 1, 'FrontierLedger remains 100% valid after commission fulfillment');

    // Crafted workshop fulfillment (flour & tools)
    const craftState = makeColony(11004, 'MillForge Test');
    craftState.day = 5;
    craftState.productionQueue = { serial: 2, flour: 12, picks: 0, tools: 15, orders: [] };
    // Find a commission with craftedAlternative (flour or tools)
    let foundFlour = false;
    let foundTools = false;
    for (let d = 5; d <= 20 && (!foundFlour || !foundTools); d++) {
      craftState.day = d;
      craftState.factionCommissions = [];
      const order = generateFactionCommission(craftState);
      if (order?.craftedAlternative?.good === 'flour' && !foundFlour) {
        foundFlour = true;
        craftState.resources[order.deliverable] = 0; // force crafted flour path
        const flourBefore = craftState.productionQueue.flour;
        const silverBefore = craftState.resources.silver;
        const favBefore = getFactionFavorLedger(craftState, order.factionId).favorBalance;
        const res = fulfillFactionCommission(craftState, order.id);
        check(
          res.ok && res.deliveredGood === 'flour' && res.silverPaid === order.craftedAlternative.rewardSilver,
          'Commission accepts real milled flour from productionQueue'
        );
        check(
          craftState.productionQueue.flour === flourBefore - order.craftedAlternative.amountRequired,
          'Crafted flour commission deducts exact flour stock'
        );
        check(
          craftState.resources.silver === silverBefore + order.craftedAlternative.rewardSilver,
          'Crafted flour commission pays exact fair silver'
        );
        check(
          getFactionFavorLedger(craftState, order.factionId).favorBalance === favBefore + 10,
          'Crafted flour commission credits real +10 favorBalance'
        );
      } else if (order?.craftedAlternative?.good === 'tools' && !foundTools) {
        foundTools = true;
        craftState.resources[order.deliverable] = 0; // force crafted tools path
        const toolsBefore = craftState.productionQueue.tools;
        const silverBefore = craftState.resources.silver;
        const favBefore = getFactionFavorLedger(craftState, order.factionId).favorBalance;
        const res = fulfillFactionCommission(craftState, order.id);
        check(
          res.ok && res.deliveredGood === 'tools' && res.silverPaid === order.craftedAlternative.rewardSilver,
          'Commission accepts real forged tools from productionQueue'
        );
        check(
          craftState.productionQueue.tools === toolsBefore - order.craftedAlternative.amountRequired,
          'Crafted tools commission deducts exact tools stock'
        );
        check(
          craftState.resources.silver === silverBefore + order.craftedAlternative.rewardSilver,
          'Crafted tools commission pays exact fair silver'
        );
        check(
          getFactionFavorLedger(craftState, order.factionId).favorBalance === favBefore + 10,
          'Crafted tools commission credits real +10 favorBalance'
        );
      }
    }
    check(foundFlour && foundTools, 'Commission generator surfaces both milled flour and forged tools craft paths');
  }

  // =========================================================================
  // 3. Organic Diplomatic Demands / Aid Opportunities & Favor Redemption
  // =========================================================================
  {
    const s = makeColony(11005, 'Envoy Crossing');
    Object.assign(s.resources, {
      wood: 150,
      steel: 100,
      stone: 120,
      raw_food: 60,
      meal: 60,
      medicine: 16,
      silver: 150,
    });

    // Step Days 2 -> 6: organic diplomatic demand/aid opportunity surfaces by Day 6!
    for (let d = 2; d <= 6; d++) {
      advanceDay(s);
    }
    const unresolved = (s.pendingFactionDemands ?? []).filter((d) => !d.resolved);
    check(
      unresolved.length === 1,
      `Calm colony organically receives 1 diplomatic demand/aid opportunity by Day 6 (got ${unresolved.length})`
    );
    const activeDemand = unresolved[0];
    check(
      (s.worldNews ?? []).some((n) => n.includes('[Envoy]') || n.includes('[Diplomacy]')),
      'Organic diplomatic demand/aid emits dispatch into state.worldNews'
    );

    // Fulfill the organic demand -> deducts stock, resolves queue item, boosts favorBalance
    const resKey = activeDemand.demand.resource;
    s.resources[resKey] = Math.max(s.resources[resKey], activeDemand.demand.amount + 20);
    const stockBefore = s.resources[resKey];
    const resp = respondToFactionDemand(s, activeDemand.factionId, activeDemand.demand, true);
    check(resp.ok && resp.accepted && resp.favorBalance > 0, 'Fulfilling organic demand builds real favorBalance');
    check(
      s.resources[resKey] === stockBefore - activeDemand.demand.amount,
      'Fulfilling organic demand deducts exact stock'
    );
    check(activeDemand.resolved === true, 'Fulfilled organic demand is marked resolved in pendingFactionDemands');

    // Combine with a fulfilled commission for the same faction -> unlocks Suppress Bandits & Trade Rebate!
    const extraComm = generateFactionCommission(s, activeDemand.factionId);
    if (extraComm) {
      s.resources[extraComm.deliverable] = extraComm.amountRequired + 10;
      fulfillFactionCommission(s, extraComm.id);
    }
    const balReady = getFactionFavorLedger(s, activeDemand.factionId).favorBalance;
    check(balReady >= 14, `Combined organic demand + commission unlocks Suppress Bandits (favor=${balReady})`);
    const suppressRes = requestFactionFavor(s, activeDemand.factionId, 'suppress_bandits');
    check(suppressRes.ok, 'Redeeming Suppress Bandits favor succeeds using organically earned favorBalance');

    // During active raid, stepDiplomaticDemandsDay holds back
    s.day += 8;
    s.pendingRaidNegotiation = {
      id: 'raid_block',
      factionId: 'bloodclaw_pirates',
      factionName: 'Bloodclaw Raiders',
      leaderName: 'Vex',
      demandSilver: 50,
      raiderCount: 2,
      tacticHint: 'Direct push',
    };
    const duringRaid = stepDiplomaticDemandsDay(s);
    check(duringRaid === null, 'Diplomatic demand cadence pauses cleanly during active raid threat');
    s.pendingRaidNegotiation = null;

    // Once calm again after 7+ days, next diplomatic request surfaces
    const nextDemand = stepDiplomaticDemandsDay(s);
    check(nextDemand !== null, 'Next diplomatic demand/aid surfaces cleanly once calm and >=7 days elapsed');
  }

  // =========================================================================
  // 4. Frontier Inn Travellers, 3-Day Meal Buffer Protection & Corridor Intel
  // =========================================================================
  {
    // A. Colony WITHOUT spare beds / meal surplus never attracts travellers
    const lean = makeColony(11006, 'Lean Outpost');
    lean.resources.meal = 10; // below (3+1)*6 = 24
    for (let d = 2; d <= 10; d++) {
      advanceDay(lean);
    }
    const leanGeo = ensureGeopoliticsLegacy17(lean);
    check(
      leanGeo.lodgingGuests.length === 0,
      'Colony lacking spare beds & 3-day meal buffer attracts 0 inn travellers (zero starvation risk)'
    );

    // B. Colonies WITH spare beds + safe meal surplus reliably attract a traveller by Day 5-10 across seeds!
    for (const seed of [11011, 11012, 11013]) {
      const innCol = makeColony(seed, `InnSeed-${seed}`);
      addInnBedsAndHall(innCol, innCol.pawns.length + 2);
      innCol.resources.meal = 55; // (3+1)*6 = 24 reserve -> 31 spare meals
      const cap = evaluateColonyInnCapacity(innCol);
      check(
        cap.hasVacancy && cap.spareMeals === 55 - (innCol.pawns.length + 1) * 6,
        `Seed ${seed}: 3-day resident meal reserve ((residents+1)*6) intact`
      );

      let arrivedByDay10 = false;
      let sharedInnWorldNews = false;
      let sharedEyewitness = false;
      const silverStart = innCol.resources.silver;
      for (let d = 2; d <= 10; d++) {
        advanceDay(innCol);
        const g = ensureGeopoliticsLegacy17(innCol);
        if (g.lodgingGuests.length >= 1) arrivedByDay10 = true;
        if ((innCol.worldNews ?? []).some((n) => n.includes('[Inn Intel]'))) sharedInnWorldNews = true;
        if (g.eyewitnessIntel.length >= 1) sharedEyewitness = true;
      }
      check(arrivedByDay10, `Seed ${seed}: Paying seasonal traveller reliably arrives by Day 5-10`);
      check(
        sharedInnWorldNews,
        `Seed ${seed}: Staying traveller shares real histfig corridor intel into state.worldNews`
      );
      check(
        sharedEyewitness,
        `Seed ${seed}: Staying traveller records eyewitness corridor intel`
      );
      check(
        innCol.resources.silver > silverStart,
        `Seed ${seed}: Paying traveller honestly paid lodging silver`
      );
    }

    // C. RF-209 52-day stress & save-size guard (< 120 KB, 3-day meal buffer NEVER starved!)
    const stress = makeColony(209001, 'Generational Hearth', 3); // 6 colonists total
    Object.assign(stress.resources, {
      wood: 240,
      steel: 90,
      stone: 120,
      raw_food: 12,
      meal: 80,
      medicine: 14,
      silver: 260,
    });
    addInnBedsAndHall(stress, 8); // 6 residents + 2 spare beds

    for (let d = 1; d <= 52; d++) {
      advanceDay(stress);
    }

    const stressGeo = ensureGeopoliticsLegacy17(stress);
    // 6 residents + 1 child = 7 * 1.5 * 3 = 31.5 meal equivalents needed for RF-209 family readiness!
    const mealEquiv = stress.resources.meal + stress.resources.raw_food * 0.5;
    check(
      mealEquiv >= 31.5,
      `52-day RF-209 stress preserves >= 3-day family meal buffer (meal=${stress.resources.meal}, raw=${stress.resources.raw_food}, equiv=${mealEquiv})`
    );
    check(
      (stress.worldNews?.length ?? 0) <= 12,
      `52-day stress keeps worldNews <= 12 (got ${stress.worldNews?.length ?? 0})`
    );
    check(
      stressGeo.eyewitnessIntel.length <= 8,
      `52-day stress keeps eyewitnessIntel <= 8 (got ${stressGeo.eyewitnessIntel.length})`
    );
    check(
      (stress.factionCommissions?.length ?? 0) <= 8,
      `52-day stress keeps factionCommissions <= 8 (got ${stress.factionCommissions?.length ?? 0})`
    );
    check(
      (stress.pendingFactionDemands?.length ?? 0) <= 2,
      `52-day stress keeps pendingFactionDemands <= 2 (got ${stress.pendingFactionDemands?.length ?? 0})`
    );
    check(
      stressGeo.lodgingGuests.length <= 8,
      `52-day stress keeps lodgingGuests <= 8 (got ${stressGeo.lodgingGuests.length})`
    );

    const saveBytes = Buffer.byteLength(exportCurrentProgress(stress), 'utf8');
    const saveKb = saveBytes / 1024;
    check(
      saveBytes < 120 * 1024,
      `52-day living world save payload strictly < 120 KB (actual=${saveKb.toFixed(2)} KB)`
    );
    // Extra check: stepFrontierInnDay respects empty capacity once meals near reserve
    const endCap = evaluateColonyInnCapacity(stress);
    const innRes = stepFrontierInnDay(stress);
    check(
      endCap.hasVacancy || innRes.arrivedGuest === null,
      'stepFrontierInnDay does not admit new guests once 3-day meal buffer is reached'
    );
  }

  return {
    assertions,
    detail:
      'Wave 11 Track 2 organic Living Histfigs, World News chronicle, Day 4+ Bannerlord Commissions (incl. crafted flour/tools, zero arbitrage, +10 favorBalance), calm 7-day Diplomatic Demands/Aid & Favors redemption, reliable Day 5-10 Frontier Inn travellers & corridor intel, 3-day meal buffer protection & <120KB save cap verified',
  };
}

export const runAllTests = runWave11LivingWorldTests;
