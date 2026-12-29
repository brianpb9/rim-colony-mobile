import { readFile } from 'node:fs/promises';
import * as path from 'node:path';
import {
  CLIMATE_TRADE_SHOCK_CATALOG,
  CLIMATE_TRADE_SHOCK_IDS,
  DIPLOMATIC_STANCE_LABELS,
  FEDERATION_FACTION_IDS,
  GALLEON_TEMPLATES,
  MARITIME_COMMODITY_CATALOG,
  MARITIME_COMMODITY_IDS,
  MARITIME_MAX_SAVE_BYTES,
  MARKET_CAP_MAX_MULTIPLIER,
  MARKET_CAP_MIN_MULTIPLIER,
  buildMaritimeAiMindDigest,
  createMaritimeTradePoliticsState,
  deriveDiplomaticStance,
  deserializeMaritimeTradePoliticsState,
  executeMaritimeTrade,
  formatMaritimeChronicleDigest,
  getCommodityMarketCapMultiplier,
  getCommodityQuote,
  getMaritimeSaveBytes,
  resolveVikingParley,
  serializeMaritimeTradePoliticsState,
  stepMaritimeTradePoliticsDay,
  type ClimateTradeShockId,
  type ColonyMaritimeInventory,
  type DiplomaticStance,
} from '../src/game/systems/maritimeTradePolitics';

function makeRichInventory(): ColonyMaritimeInventory {
  return {
    silver: 12000,
    timber: 600,
    steel: 400,
    books: 180,
    components: 140,
  };
}

function makePoorInventory(): ColonyMaritimeInventory {
  return {
    silver: 15,
    timber: 2,
    steel: 1,
    books: 0,
    components: 0,
  };
}

export async function runWave44MaritimeTradePoliticsTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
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
    throw new Error('Math.random() is strictly forbidden in Maritime Trade & Politics Engine!');
  };

  try {
    // =========================================================================
    // 1. Catalog Integrity & Initial State
    // =========================================================================
    check(
      MARITIME_COMMODITY_IDS.length === 4 &&
        MARITIME_COMMODITY_IDS.includes('timber') &&
        MARITIME_COMMODITY_IDS.includes('steel') &&
        MARITIME_COMMODITY_IDS.includes('books') &&
        MARITIME_COMMODITY_IDS.includes('components'),
      'All 4 bulk commodities (timber, steel, books, components) are defined'
    );
    check(
      GALLEON_TEMPLATES.length === 4,
      '4 distinct rotating merchant galleon templates are defined'
    );
    check(
      CLIMATE_TRADE_SHOCK_IDS.includes('trade_wind_boom') &&
        CLIMATE_TRADE_SHOCK_IDS.includes('sea_fog_blockade') &&
        CLIMATE_TRADE_SHOCK_IDS.includes('harvest_glut') &&
        CLIMATE_TRADE_SHOCK_IDS.includes('iron_shortage'),
      'All 4 named regional climate & trade shocks are defined'
    );
    check(
      FEDERATION_FACTION_IDS.length === 3,
      '3 Federation maritime factions are defined'
    );

    const initState = createMaritimeTradePoliticsState(4401, 1);
    check(initState.day === 1, 'Initial day is 1');
    check(initState.activeGalleon !== null, 'Initial merchant galleon docks on Day 1');
    check(
      initState.activeShock.id === 'calm_seas',
      'Initial climate shock starts at Calm Seas'
    );
    for (const id of MARITIME_COMMODITY_IDS) {
      check(
        getCommodityMarketCapMultiplier(initState, id) === MARKET_CAP_MAX_MULTIPLIER,
        `Initial market-cap multiplier for ${id} is 1.0`
      );
    }

    // =========================================================================
    // 2. Zero-Arbitrage Proof: buyPrice > sellPrice Across ALL Permutations
    // =========================================================================
    const stances: readonly { stance: DiplomaticStance; standing: number }[] = [
      { stance: 'allied', standing: 75 },
      { stance: 'cordial', standing: 30 },
      { stance: 'neutral', standing: 0 },
      { stance: 'strained', standing: -35 },
      { stance: 'embargo', standing: -80 },
    ];
    const saturationRatios = [0, 0.5, 1.0];

    let matrixChecked = 0;
    let matrixAllStrict = true;
    const sweepState = createMaritimeTradePoliticsState(4402, 1);

    for (const shockId of CLIMATE_TRADE_SHOCK_IDS) {
      sweepState.activeShock.id = shockId;
      for (const sEntry of stances) {
        for (const fId of FEDERATION_FACTION_IDS) {
          sweepState.factions[fId].standing = sEntry.standing;
          sweepState.factions[fId].stance = deriveDiplomaticStance(sEntry.standing);
        }
        for (const tmpl of GALLEON_TEMPLATES) {
          const mockGalleon = {
            id: tmpl.id,
            name: tmpl.name,
            captainName: 'Captain Test',
            factionId: tmpl.factionId,
            arrivedDay: 1,
            departureDay: 4,
            silverPurse: 3000,
            stock: { timber: 100, steel: 100, books: 50, components: 40 },
          };
          for (const satRatio of saturationRatios) {
            for (const cId of MARITIME_COMMODITY_IDS) {
              const def = MARITIME_COMMODITY_CATALOG[cId];
              sweepState.market[cId].soldVolume = Math.round(def.saturationThreshold * satRatio);
              const quote = getCommodityQuote(sweepState, cId, mockGalleon);
              matrixChecked += 1;
              if (!(quote.buyPrice > quote.sellPrice && quote.sellPrice >= 1)) {
                matrixAllStrict = false;
              }
            }
          }
        }
      }
    }

    check(
      matrixChecked === 5 * 5 * 4 * 3 * 4 && matrixAllStrict,
      `Zero-arbitrage matrix: buyPrice > sellPrice strictly across all ${matrixChecked} shock/stance/galleon/saturation/commodity combinations`
    );

    // Live buy-then-sell round-trip always loses silver (zero arbitrage)
    for (const cId of MARITIME_COMMODITY_IDS) {
      const rtState = createMaritimeTradePoliticsState(4403, 1);
      // Set allied standing (best possible player spread) to stress-test zero arbitrage
      for (const fId of FEDERATION_FACTION_IDS) {
        rtState.factions[fId].standing = 80;
        rtState.factions[fId].stance = 'allied';
      }
      const inv = makeRichInventory();
      const startSilver = inv.silver;
      const buyRes = executeMaritimeTrade(rtState, {
        side: 'buy',
        commodity: cId,
        quantity: 5,
        inventory: inv,
      });
      const sellRes = executeMaritimeTrade(rtState, {
        side: 'sell',
        commodity: cId,
        quantity: 5,
        inventory: inv,
      });
      check(
        buyRes.ok && sellRes.ok && inv.silver < startSilver,
        `Round-trip buy/sell of 5 ${cId} at Allied standing loses silver (${startSilver} -> ${inv.silver})`
      );
    }

    // =========================================================================
    // 3. Rotating Merchant Galleons & Zero-Mutation Trade Guardrails
    // =========================================================================
    const tradeState = createMaritimeTradePoliticsState(4404, 1);
    const poorInv = makePoorInventory();
    const poorSnapshot = JSON.stringify(poorInv);
    const stateSnapshot = serializeMaritimeTradePoliticsState(tradeState);

    const badQty = executeMaritimeTrade(tradeState, {
      side: 'buy',
      commodity: 'timber',
      quantity: 0,
      inventory: poorInv,
    });
    check(
      !badQty.ok && badQty.reason === 'invalid_quantity',
      'Zero trade quantity is rejected'
    );

    const noSilver = executeMaritimeTrade(tradeState, {
      side: 'buy',
      commodity: 'components',
      quantity: 3,
      inventory: poorInv,
    });
    check(
      !noSilver.ok && noSilver.reason === 'insufficient_colony_silver',
      'Insufficient colony silver is rejected'
    );

    const noStock = executeMaritimeTrade(tradeState, {
      side: 'buy',
      commodity: 'timber',
      quantity: 9999,
      inventory: makeRichInventory(),
    });
    check(
      !noStock.ok && noStock.reason === 'insufficient_galleon_stock',
      'Requesting more than galleon stock is rejected'
    );

    const noCargo = executeMaritimeTrade(tradeState, {
      side: 'sell',
      commodity: 'books',
      quantity: 5,
      inventory: poorInv,
    });
    check(
      !noCargo.ok && noCargo.reason === 'insufficient_colony_commodity',
      'Selling more commodity than colony holds is rejected'
    );

    check(
      JSON.stringify(poorInv) === poorSnapshot &&
        serializeMaritimeTradePoliticsState(tradeState) === stateSnapshot,
      'All rejected trades leave colony inventory and maritime state completely untouched (zero mutation)'
    );

    // Embargo rejection
    const embargoState = createMaritimeTradePoliticsState(4405, 1);
    const dockedFaction = embargoState.activeGalleon!.factionId;
    embargoState.factions[dockedFaction].standing = -70;
    embargoState.factions[dockedFaction].stance = 'embargo';
    const embargoRes = executeMaritimeTrade(embargoState, {
      side: 'buy',
      commodity: 'timber',
      quantity: 2,
      inventory: makeRichInventory(),
    });
    check(
      !embargoRes.ok && embargoRes.reason === 'faction_embargo',
      'Embargoed Federation faction blocks merchant galleon trading'
    );

    // Galleon purse limit rejection
    const purseState = createMaritimeTradePoliticsState(4406, 1);
    purseState.activeGalleon!.silverPurse = 10;
    const purseRes = executeMaritimeTrade(purseState, {
      side: 'sell',
      commodity: 'components',
      quantity: 2,
      inventory: makeRichInventory(),
    });
    check(
      !purseRes.ok && purseRes.reason === 'insufficient_galleon_silver',
      'Selling beyond galleon silver purse is rejected cleanly'
    );

    // Galleon rotation across days
    const rotState = createMaritimeTradePoliticsState(4407, 1);
    const seenGalleonIds = new Set<string>([rotState.activeGalleon!.id]);
    let sawDeparture = false;
    let sawArrival = false;
    for (let d = 2; d <= 22; d += 1) {
      const step = stepMaritimeTradePoliticsDay(rotState, { day: d });
      if (step.galleonDeparted) sawDeparture = true;
      if (step.galleonArrived && rotState.activeGalleon) {
        sawArrival = true;
        seenGalleonIds.add(rotState.activeGalleon.id);
      }
      if (rotState.activeVikingRaid) {
        // Resolve raids so they don't clutter rotation check
        resolveVikingParley(rotState, {
          choice: 'defend_clash',
          inventory: makeRichInventory(),
          colonyDefensePower: 300,
          day: d,
        });
      }
    }
    check(sawDeparture && sawArrival, 'Merchant galleons depart and new galleons arrive over time');
    check(
      seenGalleonIds.size >= 3,
      `Merchant galleons rotate through distinct templates (${seenGalleonIds.size} seen)`
    );

    // No galleon docked rejection
    const emptyPortState = createMaritimeTradePoliticsState(4408, 1);
    emptyPortState.activeGalleon = null;
    const noDockRes = executeMaritimeTrade(emptyPortState, {
      side: 'buy',
      commodity: 'timber',
      quantity: 1,
      inventory: makeRichInventory(),
    });
    check(
      !noDockRes.ok && noDockRes.reason === 'no_galleon_docked',
      'Trading while no galleon is docked is rejected cleanly'
    );

    // =========================================================================
    // 4. Norland Domestic Market Saturation & Speculation Tracker
    // =========================================================================
    const satState = createMaritimeTradePoliticsState(4409, 1);
    satState.activeGalleon!.silverPurse = 50000; // Deep purse for bulk dump test
    const satInv = makeRichInventory();
    const startStanding = satState.factions[satState.activeGalleon!.factionId].standing;
    const initialTimberQuote = getCommodityQuote(satState, 'timber');

    // Dump 200 timber (> 180 saturation threshold) in one bulk sell
    const dumpRes = executeMaritimeTrade(satState, {
      side: 'sell',
      commodity: 'timber',
      quantity: 200,
      inventory: satInv,
    });
    const postDumpMult = getCommodityMarketCapMultiplier(satState, 'timber');
    const postDumpQuote = getCommodityQuote(satState, 'timber');

    check(dumpRes.ok, 'Bulk timber sale executes cleanly');
    check(
      postDumpMult === MARKET_CAP_MIN_MULTIPLIER,
      `Excessive selling drops market-cap multiplier to 0.55 floor (got ${postDumpMult})`
    );
    check(
      dumpRes.speculationAlertRaised && satState.speculationAlerts.length >= 1,
      'Excessive selling raises Norland speculation alert'
    );
    check(
      satState.market.timber.alertLevel === 'crash_warning',
      'Market alert level escalates to crash_warning at 0.55 floor'
    );
    check(
      dumpRes.totalSilver < 200 * initialTimberQuote.sellPrice,
      `Tranche saturation curve prevents single-click bulk dump exploit (${dumpRes.totalSilver} < ${200 * initialTimberQuote.sellPrice})`
    );
    check(
      postDumpQuote.sellPrice < initialTimberQuote.sellPrice &&
        postDumpQuote.buyPrice > postDumpQuote.sellPrice,
      `Post-saturation sell price dropped (${initialTimberQuote.sellPrice} -> ${postDumpQuote.sellPrice}) while buy > sell holds`
    );
    check(
      satState.factions[satState.activeGalleon!.factionId].standing < startStanding,
      'Market dumping triggers anti-dumping diplomatic friction with Federation faction'
    );

    // Natural daily market recovery
    for (let d = 2; d <= 5; d += 1) {
      stepMaritimeTradePoliticsDay(satState, { day: d });
    }
    const recoveredMult = getCommodityMarketCapMultiplier(satState, 'timber');
    check(
      recoveredMult > MARKET_CAP_MIN_MULTIPLIER && recoveredMult <= MARKET_CAP_MAX_MULTIPLIER,
      `Daily market recovery gradually heals saturation (${MARKET_CAP_MIN_MULTIPLIER} -> ${recoveredMult})`
    );

    // =========================================================================
    // 5. Viking Longship Sea-Raiders: Parley Tribute & Full-Strength Defense Clash
    // =========================================================================
    const vikingState = createMaritimeTradePoliticsState(4410, 1);
    let raidSpawnedDay = 0;
    for (let d = 2; d <= 10 && !vikingState.activeVikingRaid; d += 1) {
      const step = stepMaritimeTradePoliticsDay(vikingState, {
        day: d,
        colonyWealth: 2400,
      });
      if (step.vikingRaidSpawned) raidSpawnedDay = d;
    }

    check(
      vikingState.activeVikingRaid !== null && raidSpawnedDay > 0,
      `Viking Longship sea-raid spawned deterministically (Day ${raidSpawnedDay})`
    );

    const raid = vikingState.activeVikingRaid!;
    check(
      raid.raiderForce >= 70 && raid.longshipCount >= 1 && raid.tributeSilver >= 180,
      `Viking raid carries real un-nerfed force (${raid.raiderForce}) and tribute (${raid.tributeSilver} silver)`
    );

    // 5a. Shortfall parley refused with zero mutation
    const poorParleyInv = makePoorInventory();
    const poorParleySnap = JSON.stringify(poorParleyInv);
    const badParley = resolveVikingParley(vikingState, {
      choice: 'pay_tribute',
      inventory: poorParleyInv,
      day: raidSpawnedDay,
    });
    check(
      !badParley.ok &&
        badParley.reason === 'insufficient_tribute' &&
        vikingState.activeVikingRaid !== null &&
        JSON.stringify(poorParleyInv) === poorParleySnap,
      'Insufficient tribute parley is rejected with zero mutation'
    );

    // 5b. Successful parley tribute payment (clone state via serialization)
    const parleyBranch = deserializeMaritimeTradePoliticsState(
      serializeMaritimeTradePoliticsState(vikingState)
    );
    const parleyInv = makeRichInventory();
    const silverBeforeParley = parleyInv.silver;
    const commBeforeParley = parleyInv[raid.tributeCommodity];
    const boldnessBefore = parleyBranch.raiderBoldness;
    const parleyRes = resolveVikingParley(parleyBranch, {
      choice: 'pay_tribute',
      inventory: parleyInv,
      day: raidSpawnedDay,
    });
    check(
      parleyRes.ok &&
        parleyRes.outcome === 'tribute_paid' &&
        parleyBranch.activeVikingRaid === null &&
        parleyInv.silver === silverBeforeParley - raid.tributeSilver &&
        parleyInv[raid.tributeCommodity] === commBeforeParley - raid.tributeCommodityQty &&
        parleyBranch.raidsParleyed === 1 &&
        parleyBranch.raiderBoldness === boldnessBefore + 1,
      'Real parley tribute debits silver & commodity, clears raid, and raises raider boldness'
    );

    // 5c. Full-strength defense clash victory (ZERO enemy nerfs!)
    const winBranch = deserializeMaritimeTradePoliticsState(
      serializeMaritimeTradePoliticsState(vikingState)
    );
    const winInv = makeRichInventory();
    const winFedBefore = winBranch.factions.northern_federation.standing;
    const winRes = resolveVikingParley(winBranch, {
      choice: 'defend_clash',
      inventory: winInv,
      colonyDefensePower: raid.raiderForce + 60,
      coastalTurretBonus: 25,
      day: raidSpawnedDay,
    });
    check(
      winRes.ok &&
        winRes.outcome === 'raiders_repelled' &&
        winRes.effectiveRaiderForce >= raid.raiderForce &&
        winBranch.raidsRepelled === 1 &&
        winBranch.factions.northern_federation.standing > winFedBefore,
      `Defense clash victory keeps full un-nerfed raider force (${winRes.effectiveRaiderForce} >= ${raid.raiderForce}) and boosts Federation standing`
    );

    // 5d. Full-strength defense clash defeat (ZERO enemy nerfs, real plunder)
    const loseBranch = deserializeMaritimeTradePoliticsState(
      serializeMaritimeTradePoliticsState(vikingState)
    );
    const loseInv = makeRichInventory();
    const silverBeforeLose = loseInv.silver;
    const loseRes = resolveVikingParley(loseBranch, {
      choice: 'defend_clash',
      inventory: loseInv,
      colonyDefensePower: 15,
      coastalTurretBonus: 0,
      day: raidSpawnedDay,
    });
    check(
      loseRes.ok &&
        loseRes.outcome === 'coast_breached' &&
        loseRes.effectiveRaiderForce >= raid.raiderForce &&
        loseInv.silver < silverBeforeLose &&
        loseInv.silver >= 0 &&
        loseRes.defenderCasualties >= 2 &&
        loseBranch.raidsLost === 1,
      `Weak coastal defense is breached by full-strength raiders (${loseRes.effectiveRaiderForce}), losing real plunder & casualties`
    );

    // 5e. Sea Fog Blockade boosts Viking raid force (+10%, never nerfed)
    const fogBranch = deserializeMaritimeTradePoliticsState(
      serializeMaritimeTradePoliticsState(vikingState)
    );
    fogBranch.activeShock.id = 'sea_fog_blockade';
    const fogRes = resolveVikingParley(fogBranch, {
      choice: 'defend_clash',
      inventory: makeRichInventory(),
      colonyDefensePower: 300,
      day: raidSpawnedDay,
    });
    check(
      fogRes.effectiveRaiderForce > raid.raiderForce,
      `Sea Fog Blockade strengthens Viking raid approach (${fogRes.effectiveRaiderForce} > ${raid.raiderForce}, zero enemy nerfs)`
    );

    // 5f. Allied Federation Escort option
    const escortBranch = deserializeMaritimeTradePoliticsState(
      serializeMaritimeTradePoliticsState(vikingState)
    );
    escortBranch.factions.northern_federation.standing = 65;
    escortBranch.factions.northern_federation.stance = 'allied';
    const escortRes = resolveVikingParley(escortBranch, {
      choice: 'federation_escort',
      inventory: makeRichInventory(),
      colonyDefensePower: Math.max(0, raid.raiderForce - 20),
      day: raidSpawnedDay,
    });
    check(
      escortRes.ok &&
        escortRes.effectiveDefensePower >= raid.raiderForce + 30 &&
        escortRes.effectiveRaiderForce >= raid.raiderForce,
      'Allied Federation naval escort reinforces defense power without nerfing Viking raider force'
    );

    // 5g. Unanswered Viking raid auto-clashes when deadline expires
    const expireBranch = deserializeMaritimeTradePoliticsState(
      serializeMaritimeTradePoliticsState(vikingState)
    );
    const expireInv = makeRichInventory();
    const expireSilverStart = expireInv.silver;
    let autoClashed = false;
    for (let d = raidSpawnedDay + 1; d <= raid.deadlineDay + 2; d += 1) {
      const step = stepMaritimeTradePoliticsDay(expireBranch, {
        day: d,
        colonyDefensePower: 10,
        colonyInventory: expireInv,
      });
      if (step.vikingAutoClashed) {
        autoClashed = true;
        break;
      }
    }
    check(
      autoClashed && expireBranch.activeVikingRaid === null && expireInv.silver < expireSilverStart,
      'Unanswered Viking raid automatically attacks at full strength when parley deadline expires'
    );

    // =========================================================================
    // 6. Regional Climate & Trade Shocks + Federation Diplomatic Stance Shifts
    // =========================================================================
    const shockState = createMaritimeTradePoliticsState(4411, 1);
    const calmSteel = getCommodityQuote(shockState, 'steel').buyPrice;
    const calmTimber = getCommodityQuote(shockState, 'timber').buyPrice;

    stepMaritimeTradePoliticsDay(shockState, { day: 2, forceShockId: 'iron_shortage' });
    const shortageSteel = getCommodityQuote(shockState, 'steel').buyPrice;
    check(
      shockState.activeShock.id === 'iron_shortage' && shortageSteel > calmSteel,
      `Iron Shortage spikes Forged Steel price (${calmSteel} -> ${shortageSteel})`
    );

    stepMaritimeTradePoliticsDay(shockState, { day: 3, forceShockId: 'harvest_glut' });
    const glutTimber = getCommodityQuote(shockState, 'timber').buyPrice;
    check(
      shockState.activeShock.id === 'harvest_glut' && glutTimber < calmTimber,
      `Harvest Glut depresses Bulk Timber price (${calmTimber} -> ${glutTimber})`
    );

    stepMaritimeTradePoliticsDay(shockState, { day: 4, forceShockId: 'trade_wind_boom' });
    check(
      CLIMATE_TRADE_SHOCK_CATALOG.trade_wind_boom.stockMultiplier > 1.2 &&
        CLIMATE_TRADE_SHOCK_CATALOG.trade_wind_boom.arrivalDelayDelta < 0,
      'Trade Wind Boom increases galleon stock/purse and accelerates port cadence'
    );

    stepMaritimeTradePoliticsDay(shockState, { day: 5, forceShockId: 'sea_fog_blockade' });
    check(
      CLIMATE_TRADE_SHOCK_CATALOG.sea_fog_blockade.arrivalDelayDelta > 0 &&
        CLIMATE_TRADE_SHOCK_CATALOG.sea_fog_blockade.stockMultiplier < 0.8,
      'Sea Fog Blockade slows galleon arrivals and tightens port cargo'
    );

    // Natural shock transitions across a 25-day simulation
    const longSim = createMaritimeTradePoliticsState(4412, 1);
    const seenShocks = new Set<ClimateTradeShockId>([longSim.activeShock.id]);
    for (let d = 2; d <= 26; d += 1) {
      const step = stepMaritimeTradePoliticsDay(longSim, { day: d });
      seenShocks.add(step.activeShockId);
    }
    check(
      seenShocks.size >= 3,
      `Regional climate & trade shocks transition organically (${seenShocks.size} distinct shocks seen)`
    );

    // Diplomatic stance tier derivation
    check(
      deriveDiplomaticStance(60) === 'allied' &&
        deriveDiplomaticStance(20) === 'cordial' &&
        deriveDiplomaticStance(0) === 'neutral' &&
        deriveDiplomaticStance(-30) === 'strained' &&
        deriveDiplomaticStance(-70) === 'embargo',
      'Federation diplomatic stance thresholds map cleanly across all 5 tiers'
    );
    check(
      Object.values(DIPLOMATIC_STANCE_LABELS).every((lbl) => !lbl.includes('_')),
      'All diplomatic stance labels are plain English'
    );

    // =========================================================================
    // 7. Plain-English Chronicle & AI Mind Digests
    // =========================================================================
    const digestState = createMaritimeTradePoliticsState(4413, 1);
    digestState.activeGalleon!.silverPurse = 25000;
    executeMaritimeTrade(digestState, {
      side: 'sell',
      commodity: 'steel',
      quantity: 90,
      inventory: makeRichInventory(),
    });
    const chronicleDigest = formatMaritimeChronicleDigest(digestState);
    const aiMindDigest = buildMaritimeAiMindDigest(digestState);

    check(
      chronicleDigest.includes('Maritime Chronicle') &&
        chronicleDigest.includes('Market Caps:') &&
        !chronicleDigest.includes('_'),
      'Plain-English Chronicle digest formats cleanly with zero raw snake_case tokens'
    );
    check(
      aiMindDigest.includes('Maritime Council Mind') &&
        aiMindDigest.includes('Speculation watch') &&
        !aiMindDigest.includes('_'),
      'Plain-English AI Mind digest surfaces speculation & political guidance with zero raw snake_case tokens'
    );

    // =========================================================================
    // 8. < 2.5 KB Lossless Save Round-Trip
    // =========================================================================
    const heavyState = createMaritimeTradePoliticsState(4414, 1);
    heavyState.activeGalleon!.silverPurse = 40000;
    const heavyInv = makeRichInventory();
    executeMaritimeTrade(heavyState, {
      side: 'sell',
      commodity: 'timber',
      quantity: 190,
      inventory: heavyInv,
    });
    executeMaritimeTrade(heavyState, {
      side: 'sell',
      commodity: 'steel',
      quantity: 95,
      inventory: heavyInv,
    });
    for (let d = 2; d <= 12; d += 1) {
      stepMaritimeTradePoliticsDay(heavyState, { day: d, colonyWealth: 3200 });
      if (heavyState.activeVikingRaid && heavyState.activeGalleon) break;
    }

    const savedJson = serializeMaritimeTradePoliticsState(heavyState);
    const saveBytes = getMaritimeSaveBytes(heavyState);
    const restored = deserializeMaritimeTradePoliticsState(savedJson);
    const reSavedJson = serializeMaritimeTradePoliticsState(restored);

    check(
      saveBytes < MARITIME_MAX_SAVE_BYTES,
      `Serialized maritime save stays strictly under 2.5 KB (${saveBytes} / ${MARITIME_MAX_SAVE_BYTES} bytes)`
    );
    check(
      savedJson === reSavedJson,
      'Save round-trip (serialize -> deserialize -> serialize) is bit-for-bit lossless'
    );
    check(
      restored.day === heavyState.day &&
        restored.rngState === heavyState.rngState &&
        restored.activeShock.id === heavyState.activeShock.id &&
        getCommodityMarketCapMultiplier(restored, 'timber') ===
          getCommodityMarketCapMultiplier(heavyState, 'timber') &&
        restored.factions.northern_federation.standing ===
          heavyState.factions.northern_federation.standing,
      'Deserialized state preserves day, RNG cursor, active shock, market multipliers, and Federation standings'
    );

    let corruptThrew = false;
    try {
      deserializeMaritimeTradePoliticsState('{"v":999}');
    } catch {
      corruptThrew = true;
    }
    check(corruptThrew, 'Unsupported/corrupt save payload throws cleanly');

    // =========================================================================
    // 9. Full Determinism & 0 Math.random() Source Audit
    // =========================================================================
    const runDeterministicSim = (): string => {
      const s = createMaritimeTradePoliticsState(4499, 1);
      const inv = makeRichInventory();
      for (let d = 2; d <= 20; d += 1) {
        stepMaritimeTradePoliticsDay(s, {
          day: d,
          colonyWealth: inv.silver,
          colonyDefensePower: 140,
          colonyInventory: inv,
        });
        if (s.activeGalleon && d % 3 === 0) {
          executeMaritimeTrade(s, {
            side: 'sell',
            commodity: 'timber',
            quantity: 25,
            inventory: inv,
            day: d,
          });
        }
        if (s.activeVikingRaid) {
          resolveVikingParley(s, {
            choice: d % 2 === 0 ? 'defend_clash' : 'pay_tribute',
            inventory: inv,
            colonyDefensePower: 145,
            coastalTurretBonus: 20,
            day: d,
          });
        }
      }
      return serializeMaritimeTradePoliticsState(s);
    };

    const simA = runDeterministicSim();
    const simB = runDeterministicSim();
    check(
      simA === simB,
      'Two identical seeded 20-day maritime/politics simulations produce bit-for-bit identical output'
    );

    const srcPath = path.resolve(
      process.cwd(),
      'src/game/systems/maritimeTradePolitics.ts'
    );
    const srcText = await readFile(srcPath, 'utf8');
    check(
      !srcText.includes('Math.random'),
      'Source audit: src/game/systems/maritimeTradePolitics.ts contains 0 occurrences of Math.random'
    );
  } finally {
    Math.random = originalMathRandom;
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
    summary: `${assertions} assertions passed (rotating Merchant Galleons with strict buy > sell zero-arbitrage across all 600 permutations, Viking Longship parley & zero-nerf defense clashes, Norland market saturation 1.0->0.55 & speculation alerts, 4 regional climate shocks & Federation diplomatic shifts, plain-English Chronicle & AI Mind digests, < 2.5 KB lossless save, 0 Math.random()).`,
  };
}

if (
  typeof process !== 'undefined' &&
  process.argv[1]?.includes('wave44MaritimeTradePolitics')
) {
  runWave44MaritimeTradePoliticsTests()
    .then((res) => {
      console.log(
        `${res.passed ? 'PASS' : 'FAIL'} [wave44MaritimeTradePolitics]: ${res.summary}`
      );
      if (!res.passed) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
