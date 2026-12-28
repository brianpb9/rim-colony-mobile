import fs from 'node:fs';
import path from 'node:path';
import {
  ALLIED_CALL_COOLDOWN_DAYS,
  ALLIED_CALL_GOODWILL_COST,
  ALLIED_CALL_SILVER_FEE,
  CHEMFUEL_PER_TILE,
  COLONIST_BASE_MASS_KG,
  COMMS_CONSOLE_POWER_W,
  COMMS_ORBITAL_PODS_SAVE_MAX_BYTES,
  COMMS_STRUCTURE_CATALOG,
  COMMS_STRUCTURE_IDS,
  ORBITAL_ITEM_IDS,
  ORBITAL_ROTATION_MAX_DAYS,
  ORBITAL_ROTATION_MIN_DAYS,
  ORBITAL_SHIP_ARCHETYPES,
  ORBITAL_TRADE_BEACON_POWER_W,
  ORBITAL_TRADE_BEACON_RADIUS,
  ORBITAL_WINDOW_DAYS,
  POD_LAUNCHER_MAX_FUEL,
  TRANSPORT_POD_MAX_MASS_KG,
  buildCommsOrbitalAiMindDigest,
  buildCommsStructure,
  calculatePodFuelCost,
  calculatePodPayloadMassKg,
  callAlliedFaction,
  createInitialCommsOrbitalPodsState,
  deconstructCommsStructure,
  deserializeCommsOrbitalPodsState,
  executeOrbitalTrade,
  formatCommsOrbitalChronicleDigest,
  getBeaconCoveredInventory,
  getOrbitalItemPrices,
  getStructureBuildCostSilver,
  getStructureSalvageSilver,
  getTotalCommsPowerDrawW,
  hailOrbitalShip,
  isShipInOrbit,
  isTileCoveredByBeacon,
  launchTransportPod,
  measureCommsOrbitalPodsSaveBytes,
  refuelPodLauncher,
  serializeCommsOrbitalPodsState,
  tickCommsOrbitalPods,
  verifyOrbitalZeroArbitrage,
  type ColonyResourceMap,
  type OrbitalShipArchetype,
  type StockpileTile,
} from '../src/game/systems/commsOrbitalPods';

export async function runWave36CommsOrbitalPodsTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const failures: string[] = [];

  const check = (cond: boolean, message: string): void => {
    assertions += 1;
    if (!cond) {
      failures.push(message);
    }
  };

  const allTechs = ['electricity', 'transport_pods', 'fabrication'];
  const richResources = (): ColonyResourceMap => ({
    wood: 500,
    steel: 1500,
    component: 40,
    chemfuel: 800,
    meal: 120,
    medicine: 60,
    cloth: 200,
    silver: 5000,
  });

  // --------------------------------------------------------------------------
  // 1. Structure Catalog, Power Specs, Tech Gating & Salvage Zero-Arbitrage
  // --------------------------------------------------------------------------
  check(
    COMMS_STRUCTURE_IDS.length === 4,
    `Expected 4 comms/pod structures, got ${COMMS_STRUCTURE_IDS.length}`
  );
  check(
    COMMS_STRUCTURE_CATALOG.comms_console.powerW === 200 &&
      COMMS_CONSOLE_POWER_W === 200,
    'Comms Console must draw 200W'
  );
  check(
    COMMS_STRUCTURE_CATALOG.orbital_trade_beacon.powerW === 40 &&
      ORBITAL_TRADE_BEACON_POWER_W === 40 &&
      ORBITAL_TRADE_BEACON_RADIUS === 7,
    'Orbital Trade Beacon must draw 40W with radius 7 coverage'
  );

  for (const sid of COMMS_STRUCTURE_IDS) {
    const buildVal = getStructureBuildCostSilver(sid);
    const salvageVal = getStructureSalvageSilver(sid);
    check(
      buildVal > 0 && salvageVal < buildVal,
      `${sid}: salvage (${salvageVal}) must be strictly < build cost (${buildVal})`
    );
  }

  let state = createInitialCommsOrbitalPodsState({ seed: 4242, day: 1 });
  let bag = richResources();

  // Tech gating check
  const noTechConsole = buildCommsStructure(state, {
    id: 'comms_console',
    x: 5,
    y: 5,
    resources: bag,
    unlockedTechs: [],
  });
  check(
    !noTechConsole.ok && Boolean(noTechConsole.reason?.includes('electricity')),
    'Comms Console must require electricity tech'
  );

  const noTechPod = buildCommsStructure(state, {
    id: 'pod_launcher',
    x: 20,
    y: 5,
    resources: bag,
    unlockedTechs: ['electricity'],
  });
  check(
    !noTechPod.ok && Boolean(noTechPod.reason?.includes('transport_pods')),
    'Pod Launcher must require transport_pods tech'
  );

  // Build Comms Console + Orbital Trade Beacon + 2 Pod Launchers + 2 Transport Pods
  const bConsole = buildCommsStructure(state, {
    id: 'comms_console',
    x: 5,
    y: 5,
    resources: bag,
    unlockedTechs: allTechs,
  });
  check(bConsole.ok && bConsole.uid !== undefined, 'Built Comms Console');
  state = bConsole.state;
  bag = bConsole.resources;

  const bBeacon = buildCommsStructure(state, {
    id: 'orbital_trade_beacon',
    x: 10,
    y: 10,
    resources: bag,
    unlockedTechs: allTechs,
  });
  check(bBeacon.ok && bBeacon.uid !== undefined, 'Built Orbital Trade Beacon');
  state = bBeacon.state;
  bag = bBeacon.resources;

  check(
    getTotalCommsPowerDrawW(state, true) === 240,
    `Expected 240W total draw (200W + 40W), got ${getTotalCommsPowerDrawW(state, true)}`
  );
  check(
    getTotalCommsPowerDrawW(state, false) === 0,
    'Power draw during blackout must be 0W'
  );

  // Deconstruct test (on a temporary beacon)
  const tempBeacon = buildCommsStructure(state, {
    id: 'orbital_trade_beacon',
    x: 30,
    y: 30,
    resources: bag,
    unlockedTechs: allTechs,
  });
  check(tempBeacon.ok && Boolean(tempBeacon.uid), 'Built temp beacon for salvage check');
  const steelBeforeDecon = tempBeacon.resources.steel ?? 0;
  const deconRes = deconstructCommsStructure(tempBeacon.state, {
    uid: tempBeacon.uid!,
    resources: tempBeacon.resources,
  });
  check(
    deconRes.ok && (deconRes.resources.steel ?? 0) === steelBeforeDecon + 20,
    'Deconstructing beacon refunds 50% steel (20 of 40) with zero arbitrage'
  );

  // --------------------------------------------------------------------------
  // 2. Mathematical Zero-Arbitrage Proof (All Items x All Ships x Social 0..20)
  // --------------------------------------------------------------------------
  const arbAudit = verifyOrbitalZeroArbitrage();
  check(
    arbAudit.valid && arbAudit.violations.length === 0,
    `Zero-arbitrage audit failed: ${arbAudit.violations.slice(0, 3).join('; ')}`
  );
  check(
    arbAudit.itemsChecked === ORBITAL_ITEM_IDS.length && arbAudit.minSpreadSilver >= 1,
    `Audit checked ${arbAudit.itemsChecked} items with min spread ${arbAudit.minSpreadSilver}s >= 1s`
  );

  for (const itemId of ORBITAL_ITEM_IDS) {
    for (const arch of ORBITAL_SHIP_ARCHETYPES) {
      const p0 = getOrbitalItemPrices(itemId, arch, 0);
      const p20 = getOrbitalItemPrices(itemId, arch, 20);
      check(
        p0.buyPrice > p0.sellPrice && p20.buyPrice > p20.sellPrice,
        `${itemId}@${arch}: buyPrice must strictly exceed sellPrice at social 0 & 20`
      );
      check(
        p20.buyPrice <= p0.buyPrice && p20.sellPrice >= p0.sellPrice,
        `${itemId}@${arch}: higher social skill should never worsen trade prices`
      );
    }
  }

  // --------------------------------------------------------------------------
  // 3. Deterministic Orbital Ship Rotation (6–10d interval, 2-day window)
  // --------------------------------------------------------------------------
  const simJump = tickCommsOrbitalPods(
    createInitialCommsOrbitalPodsState({ seed: 7777, day: 1 }),
    60
  );
  let simStep = createInitialCommsOrbitalPodsState({ seed: 7777, day: 1 });
  const seenShipIds = new Set<string>();
  const arrivalDays: number[] = [];
  const seenArchetypes = new Set<OrbitalShipArchetype>();

  for (let d = 2; d <= 60; d += 1) {
    simStep = tickCommsOrbitalPods(simStep, d);
    if (simStep.activeShip && !seenShipIds.has(simStep.activeShip.id)) {
      seenShipIds.add(simStep.activeShip.id);
      arrivalDays.push(simStep.activeShip.arrivalDay);
      seenArchetypes.add(simStep.activeShip.archetype);
      const windowDays =
        simStep.activeShip.departureDay - simStep.activeShip.arrivalDay;
      check(
        windowDays === ORBITAL_WINDOW_DAYS,
        `Ship ${simStep.activeShip.id} must have exact 2-day orbit window (got ${windowDays})`
      );
      check(
        isShipInOrbit(simStep.activeShip, simStep.activeShip.arrivalDay) &&
          isShipInOrbit(simStep.activeShip, simStep.activeShip.arrivalDay + 1) &&
          !isShipInOrbit(simStep.activeShip, simStep.activeShip.departureDay),
        `Ship ${simStep.activeShip.id} orbit window boundaries must be [arrival, arrival+2)`
      );
    }
  }

  check(
    JSON.stringify(simJump) === JSON.stringify(simStep),
    'Deterministic tick invariance: jumping to Day 60 === stepping 1 day at a time'
  );
  check(
    arrivalDays.length >= 5,
    `Expected >= 5 orbital ships over 60 days, got ${arrivalDays.length}`
  );
  for (let i = 1; i < arrivalDays.length; i += 1) {
    const gap = arrivalDays[i] - arrivalDays[i - 1];
    check(
      gap >= ORBITAL_ROTATION_MIN_DAYS && gap <= ORBITAL_ROTATION_MAX_DAYS,
      `Rotation gap ${gap}d between ships must be within 6..10 days`
    );
  }
  check(
    seenArchetypes.size === 4,
    `All 4 orbital ship archetypes must appear across rotations (got ${Array.from(seenArchetypes).join(', ')})`
  );

  // --------------------------------------------------------------------------
  // 4. Comms Console Hailing & Allied Faction Calls (15 goodwill or 60 Silver)
  // --------------------------------------------------------------------------
  // Advance main state until first orbital ship enters orbit
  state = tickCommsOrbitalPods(state, state.nextShipArrivalDay);
  check(
    state.activeShip !== null && isShipInOrbit(state.activeShip, state.currentDay),
    `Expected orbital ship in orbit on Day ${state.currentDay}`
  );

  // Blackout blocks hailing
  const hailBlackout = hailOrbitalShip(state, {
    gridPowered: false,
    negotiatorName: 'Elena',
    negotiatorSocial: 10,
  });
  check(
    !hailBlackout.ok && Boolean(hailBlackout.reason?.includes('200W')),
    'Unpowered Comms Console must block hailing orbital ships'
  );

  const hailOk = hailOrbitalShip(state, {
    gridPowered: true,
    negotiatorName: 'Elena',
    negotiatorSocial: 10,
  });
  check(
    hailOk.ok &&
      hailOk.remainingOrbitDays === 2 &&
      hailOk.quotes.length > 0 &&
      hailOk.quotes.every((q) => q.buyPrice > q.sellPrice),
    'Powered Comms Console hails active orbital ship and returns zero-arbitrage quotes'
  );
  state = hailOk.state;

  // Allied Faction Calls: reject blackout, reject non-allied, enforce 15 goodwill OR 60 Silver
  const callUnpowered = callAlliedFaction(state, {
    factionId: 'outlander_union',
    purpose: 'request_trade_caravan',
    paymentMethod: 'goodwill',
    gridPowered: false,
    colonySilver: 200,
    negotiatorName: 'Elena',
  });
  check(!callUnpowered.ok, 'Unpowered Comms Console must block allied faction calls');

  const callNonAllied = callAlliedFaction(state, {
    factionId: 'sable_guild',
    purpose: 'request_military_aid',
    paymentMethod: 'silver',
    gridPowered: true,
    colonySilver: 200,
    negotiatorName: 'Elena',
  });
  check(
    !callNonAllied.ok && Boolean(callNonAllied.reason?.includes('not allied')),
    'Non-allied faction (goodwill 25 < 75) cannot be called'
  );

  const callBrokeSilver = callAlliedFaction(state, {
    factionId: 'iron_pact',
    purpose: 'request_supply_escort',
    paymentMethod: 'silver',
    gridPowered: true,
    colonySilver: 59,
    negotiatorName: 'Elena',
  });
  check(
    !callBrokeSilver.ok && callBrokeSilver.colonySilver === 59,
    'Zero freebies: calling with 59 Silver (< 60 Silver escort fee) must fail'
  );

  // Pay with 15 goodwill
  const callGoodwill = callAlliedFaction(state, {
    factionId: 'outlander_union',
    purpose: 'request_trade_caravan',
    paymentMethod: 'goodwill',
    gridPowered: true,
    colonySilver: 200,
    negotiatorName: 'Elena',
  });
  check(
    callGoodwill.ok &&
      callGoodwill.receipt?.costAmount === ALLIED_CALL_GOODWILL_COST &&
      callGoodwill.colonySilver === 200,
    'Allied call with goodwill succeeds and leaves Silver untouched'
  );
  state = callGoodwill.state;
  const outlanderAfter = state.factions.find((f) => f.id === 'outlander_union')!;
  check(
    outlanderAfter.goodwill === 82 - ALLIED_CALL_GOODWILL_COST &&
      outlanderAfter.cooldownUntilDay === state.currentDay + ALLIED_CALL_COOLDOWN_DAYS,
    `Outlander Union goodwill must drop by 15 (82 -> 67, got ${outlanderAfter.goodwill}) and set cooldown`
  );

  // Cooldown enforcement
  const callCooldown = callAlliedFaction(state, {
    factionId: 'outlander_union',
    purpose: 'request_military_aid',
    paymentMethod: 'silver',
    gridPowered: true,
    colonySilver: 200,
    negotiatorName: 'Elena',
  });
  check(!callCooldown.ok, 'Faction comms cooldown must block immediate repeat call');

  // Pay with 60 Silver escort fee on Iron Pact
  const callSilver = callAlliedFaction(state, {
    factionId: 'iron_pact',
    purpose: 'request_military_aid',
    paymentMethod: 'silver',
    gridPowered: true,
    colonySilver: 200,
    negotiatorName: 'Elena',
  });
  check(
    callSilver.ok &&
      callSilver.colonySilver === 200 - ALLIED_CALL_SILVER_FEE &&
      callSilver.receipt?.costAmount === ALLIED_CALL_SILVER_FEE &&
      callSilver.receipt?.etaDay === state.currentDay + 1,
    'Allied military aid call deducts exact 60 Silver escort fee and schedules ETA'
  );
  state = callSilver.state;

  // --------------------------------------------------------------------------
  // 5. Orbital Trade Beacon (r=7) Coverage & Strict Silver/Item Conservation
  // --------------------------------------------------------------------------
  check(
    isTileCoveredByBeacon(10, 17, state, true),
    'Tile at exact distance 7 from beacon (10,10) must be covered'
  );
  check(
    !isTileCoveredByBeacon(10, 18, state, true),
    'Tile at distance 8 from beacon (10,10) must NOT be covered'
  );
  check(
    isTileCoveredByBeacon(14, 15, state, true) &&
      !isTileCoveredByBeacon(15, 15, state, true),
    'Circular radius-7 check: (14,15) d=6.40 covered, (15,15) d=7.07 not covered'
  );
  check(
    !isTileCoveredByBeacon(10, 10, state, false),
    'Unpowered beacon must cover 0 tiles'
  );

  let stockpileTiles: StockpileTile[] = [
    {
      id: 'covered_main',
      x: 10,
      y: 12,
      silver: 1500,
      items: { component: 10, steel: 100, medicine: 15 },
    },
    {
      id: 'outside_barn',
      x: 25,
      y: 25,
      silver: 9000,
      items: { component: 50 },
    },
  ];

  const cov = getBeaconCoveredInventory(state, stockpileTiles, true);
  check(
    cov.coveredTileCount === 1 &&
      cov.uncoveredTileCount === 1 &&
      cov.silver === 1500 &&
      cov.items.component === 10,
    'Beacon inventory must strictly exclude uncovered tiles (distance > 7)'
  );

  // Pick an item traded by the active ship
  const tradeItem = hailOk.quotes.find((q) => q.itemId === 'component') ?? hailOk.quotes[0];
  const buyQty = Math.min(2, tradeItem.shipStock);

  // Ensure unpowered trade is rejected
  const unpoweredBuy = executeOrbitalTrade(state, {
    side: 'buy',
    itemId: tradeItem.itemId,
    qty: buyQty,
    tiles: stockpileTiles,
    gridPowered: false,
    negotiatorSocial: 10,
  });
  check(!unpoweredBuy.ok, 'Orbital trade must fail during blackout');

  // Execute BUY via orbital drop-pod and verify strict Silver & item conservation
  const buyRes = executeOrbitalTrade(state, {
    side: 'buy',
    itemId: tradeItem.itemId,
    qty: buyQty,
    tiles: stockpileTiles,
    gridPowered: true,
    negotiatorSocial: 10,
  });
  check(buyRes.ok && buyRes.conservation !== undefined, `Orbital buy of ${tradeItem.itemId} succeeded`);
  if (buyRes.ok && buyRes.conservation) {
    check(
      buyRes.conservation.totalSilverBefore === buyRes.conservation.totalSilverAfter,
      `Buy Silver conservation failed: ${buyRes.conservation.totalSilverBefore} != ${buyRes.conservation.totalSilverAfter}`
    );
    check(
      buyRes.conservation.totalItemBefore === buyRes.conservation.totalItemAfter,
      `Buy item conservation failed: ${buyRes.conservation.totalItemBefore} != ${buyRes.conservation.totalItemAfter}`
    );
    check(
      buyRes.conservation.colonySilverAfter ===
        buyRes.conservation.colonySilverBefore - buyRes.receipt!.totalSilver,
      'Colony Silver decreased by exact purchase total'
    );
  }
  state = buyRes.state;
  stockpileTiles = buyRes.tiles;

  // Immediate SELL back of the exact same bought quantity -> strict conservation AND net Silver loss (zero arbitrage)
  const silverBeforeRoundTrip =
    buyRes.conservation!.colonySilverBefore;
  const sellRes = executeOrbitalTrade(state, {
    side: 'sell',
    itemId: tradeItem.itemId,
    qty: buyQty,
    tiles: stockpileTiles,
    gridPowered: true,
    negotiatorSocial: 10,
  });
  check(sellRes.ok && sellRes.conservation !== undefined, `Orbital sell of ${tradeItem.itemId} succeeded`);
  if (sellRes.ok && sellRes.conservation) {
    check(
      sellRes.conservation.totalSilverBefore === sellRes.conservation.totalSilverAfter,
      'Sell Silver conservation must hold exactly'
    );
    check(
      sellRes.conservation.totalItemBefore === sellRes.conservation.totalItemAfter,
      'Sell item conservation must hold exactly'
    );
    check(
      sellRes.conservation.colonySilverAfter < silverBeforeRoundTrip,
      `Round-trip buy+sell must lose Silver (before=${silverBeforeRoundTrip}, after=${sellRes.conservation.colonySilverAfter})`
    );
  }
  state = sellRes.state;
  stockpileTiles = sellRes.tiles;

  // Attempt to sell items that only exist outside beacon radius 7 -> must fail
  const sellOutside = executeOrbitalTrade(state, {
    side: 'sell',
    itemId: 'component',
    qty: 20, // covered has 10, outside_barn has 50
    tiles: stockpileTiles,
    gridPowered: true,
    negotiatorSocial: 10,
  });
  check(
    !sellOutside.ok && Boolean(sellOutside.reason?.includes('radius 7')),
    'Cannot sell items sitting outside radius-7 beacon coverage'
  );

  // --------------------------------------------------------------------------
  // 6. Transport Pods: 2.25 Chemfuel/tile, 150 kg / 1 Colonist + Gear, 3 Missions
  // --------------------------------------------------------------------------
  check(
    CHEMFUEL_PER_TILE === 2.25 &&
      calculatePodFuelCost(10) === 22.5 &&
      calculatePodFuelCost(20) === 45 &&
      calculatePodFuelCost(66) === 148.5,
    'Chemfuel cost must be exact 2.25 per tile distance'
  );
  check(
    TRANSPORT_POD_MAX_MASS_KG === 150 &&
      POD_LAUNCHER_MAX_FUEL === 150 &&
      COLONIST_BASE_MASS_KG === 70,
    'Pod mass cap (150 kg), max fuel (150), and colonist base mass (70 kg) match spec'
  );

  // Build 3 Pod Launchers and mount 3 Transport Pods
  const launcherUids: string[] = [];
  for (let i = 0; i < 3; i += 1) {
    const bL = buildCommsStructure(state, {
      id: 'pod_launcher',
      x: 20 + i * 2,
      y: 5,
      resources: bag,
      unlockedTechs: allTechs,
    });
    check(bL.ok && Boolean(bL.uid), `Built Pod Launcher #${i + 1}`);
    state = bL.state;
    bag = bL.resources;
    launcherUids.push(bL.uid!);

    const bP = buildCommsStructure(state, {
      id: 'transport_pod',
      x: 20 + i * 2,
      y: 5,
      launcherUid: bL.uid!,
      resources: bag,
      unlockedTechs: allTechs,
    });
    check(bP.ok, `Mounted Transport Pod on ${bL.uid}`);
    state = bP.state;
    bag = bP.resources;

    const rf = refuelPodLauncher(state, {
      launcherUid: bL.uid!,
      chemfuelAmount: 100,
      resources: bag,
    });
    check(rf.ok && rf.addedChemfuel === 100, `Refueled ${bL.uid} with 100 Chemfuel`);
    state = rf.state;
    bag = rf.resources;
  }

  // Reject overloaded pod (> 150 kg)
  const overloadRes = launchTransportPod(state, {
    launcherUid: launcherUids[0],
    kind: 'gift_pod',
    distanceTiles: 10,
    targetId: 'sable_guild',
    targetName: 'Sable Guild',
    resources: bag,
    cargo: { wood: 151 }, // 151 kg > 150 kg
  });
  check(
    !overloadRes.ok && Boolean(overloadRes.reason?.includes('150 kg')),
    'Overloaded Transport Pod (> 150 kg) must be rejected'
  );

  // Reject > 1 colonist in a single pod
  const twoColonistsRes = launchTransportPod(state, {
    launcherUid: launcherUids[2],
    kind: 'rapid_assault_pod',
    distanceTiles: 12,
    targetId: 'raid_iron_keep',
    targetName: 'Iron Keep',
    resources: bag,
    colonist: { colonistId: 'col_1', colonistName: 'Vex', gearMassKg: 10 },
    extraColonists: [{ colonistId: 'col_2', colonistName: 'Kira', gearMassKg: 10 }],
  });
  check(
    !twoColonistsRes.ok && Boolean(twoColonistsRes.reason?.includes('max 1 colonist')),
    'Transport Pod carrying > 1 colonist must be rejected'
  );

  // Reject empty / zero-value Gift Pod (zero freebies)
  const emptyGift = launchTransportPod(state, {
    launcherUid: launcherUids[0],
    kind: 'gift_pod',
    distanceTiles: 10,
    targetId: 'sable_guild',
    targetName: 'Sable Guild',
    resources: bag,
    cargo: { wood: 5 }, // 10 Silver < 25 Silver minimum
  });
  check(!emptyGift.ok, 'Zero-freebie guard: Gift Pod worth < 25 Silver must be rejected');

  // Mission 1: Gift Pod (real goods -> faction goodwill)
  const sableBefore = state.factions.find((f) => f.id === 'sable_guild')!.goodwill;
  const clothBefore = bag.cloth ?? 0;
  const giftRes = launchTransportPod(state, {
    launcherUid: launcherUids[0],
    kind: 'gift_pod',
    distanceTiles: 12, // 27 Chemfuel
    targetId: 'sable_guild',
    targetName: 'Sable Guild',
    resources: bag,
    cargo: { cloth: 100, medicine: 10 }, // 100*0.25 + 10*0.5 = 30 kg, value = 400 + 220 = 620 Silver -> +24 goodwill
  });
  check(
    giftRes.ok &&
      giftRes.receipt?.chemfuelSpent === 27 &&
      giftRes.receipt?.totalMassKg === 30 &&
      giftRes.giftGoodwillGain === 24 &&
      (giftRes.resources.cloth ?? 0) === clothBefore - 100,
    `Gift Pod must deduct real goods, spend 27 Chemfuel (12*2.25), and grant +24 goodwill`
  );
  state = giftRes.state;
  bag = giftRes.resources;
  const sableAfter = state.factions.find((f) => f.id === 'sable_guild')!.goodwill;
  check(
    sableAfter === sableBefore + 24,
    `Sable Guild goodwill must rise from ${sableBefore} to ${sableBefore + 24} (got ${sableAfter})`
  );
  const launcher0After = state.structures.find((s) => s.uid === launcherUids[0])!;
  check(
    !launcher0After.hasPod && launcher0After.fuelChemfuel === 73,
    'Launcher 0 must expend its Transport Pod and retain exact 73 Chemfuel (100 - 27)'
  );

  // Mission 2: Emergency Supply Drop (to Echo Sister City)
  const mealsBefore = bag.meal ?? 0;
  const medBefore = bag.medicine ?? 0;
  const supplyRes = launchTransportPod(state, {
    launcherUid: launcherUids[1],
    kind: 'emergency_supply_drop',
    distanceTiles: 20, // 45 Chemfuel
    targetId: 'echo_riverhold',
    targetName: 'Echo Riverhold',
    resources: bag,
    cargo: { meal: 40, medicine: 10 }, // 20 + 5 = 25 kg
  });
  check(
    supplyRes.ok &&
      supplyRes.receipt?.chemfuelSpent === 45 &&
      supplyRes.emergencySupplyPayload !== undefined &&
      supplyRes.emergencySupplyPayload.targetCityId === 'echo_riverhold' &&
      supplyRes.emergencySupplyPayload.loyaltyBoost > 0 &&
      (supplyRes.resources.meal ?? 0) === mealsBefore - 40 &&
      (supplyRes.resources.medicine ?? 0) === medBefore - 10,
    'Emergency Supply Drop must deduct real meals/medicine, spend 45 Chemfuel, and emit Echo Sister City relief payload'
  );
  state = supplyRes.state;
  bag = supplyRes.resources;

  // Mission 3: Rapid Assault Drop-Pod (1 colonist + gear into Offensive Raid)
  const assaultMass = calculatePodPayloadMassKg({
    colonist: {
      colonistId: 'col_vex',
      colonistName: 'Vex',
      gearMassKg: 28,
      weaponId: 'charge_rifle',
      combatRating: 18,
    },
    cargo: { meal: 6, medicine: 4 }, // 3 + 2 = 5 kg -> total 70 + 28 + 5 = 103 kg <= 150 kg
  });
  check(assaultMass === 103, `Expected assault pod mass 103 kg, got ${assaultMass}`);

  const assaultRes = launchTransportPod(state, {
    launcherUid: launcherUids[2],
    kind: 'rapid_assault_pod',
    distanceTiles: 16, // 36 Chemfuel
    targetId: 'raid_obsidian_citadel',
    targetName: 'Obsidian Citadel',
    resources: bag,
    colonist: {
      colonistId: 'col_vex',
      colonistName: 'Vex',
      gearMassKg: 28,
      weaponId: 'charge_rifle',
      combatRating: 18,
    },
    cargo: { meal: 6, medicine: 4 },
    dropZoneX: 14,
    dropZoneY: 8,
  });
  check(
    assaultRes.ok &&
      assaultRes.receipt?.chemfuelSpent === 36 &&
      assaultRes.receipt?.totalMassKg === 103 &&
      assaultRes.receipt?.colonistId === 'col_vex' &&
      assaultRes.rapidAssaultPayload?.travelMode === 'transport_pod' &&
      assaultRes.rapidAssaultPayload?.dropZoneX === 14 &&
      assaultRes.rapidAssaultPayload?.dropZoneY === 8,
    'Rapid Assault Drop-Pod must deploy 1 colonist + gear + supplies with 36 Chemfuel and transport_pod raid payload'
  );
  state = assaultRes.state;
  bag = assaultRes.resources;

  // Verify launcher cannot re-launch without building a new Transport Pod
  const relaunchWithoutPod = launchTransportPod(state, {
    launcherUid: launcherUids[2],
    kind: 'rapid_assault_pod',
    distanceTiles: 5,
    targetId: 'raid_2',
    targetName: 'Outpost',
    resources: bag,
    colonist: { colonistId: 'col_2', colonistName: 'Kira', gearMassKg: 10 },
  });
  check(
    !relaunchWithoutPod.ok && Boolean(relaunchWithoutPod.reason?.includes('no mounted Transport Pod')),
    'Expended launcher must require a new Transport Pod before re-launching'
  );

  // --------------------------------------------------------------------------
  // 7. Compact Lossless Serialization (< 4 KB), Chronicle & AI Mind Digests
  // --------------------------------------------------------------------------
  const saveBytes = measureCommsOrbitalPodsSaveBytes(state);
  check(
    saveBytes < COMMS_ORBITAL_PODS_SAVE_MAX_BYTES,
    `Late-game save must be strictly < 4 KB (got ${saveBytes} bytes)`
  );

  const compactJson = JSON.stringify(serializeCommsOrbitalPodsState(state));
  const restored = deserializeCommsOrbitalPodsState(JSON.parse(compactJson));
  check(
    JSON.stringify(restored) === JSON.stringify(state),
    'deserializeCommsOrbitalPodsState(serializeCommsOrbitalPodsState(state)) must be 100% lossless'
  );
  check(!/\bNaN\b/.test(compactJson), 'Runtime audit: 0 NaN in serialized save');

  // Chronicle & AI Mind digests
  const chronicleLines = formatCommsOrbitalChronicleDigest(state, 5);
  check(
    chronicleLines.length === 5 && chronicleLines.every((l) => l.startsWith('Day ')),
    'Plain-English Chronicle digest formats Day N entries'
  );

  const digestPowered = buildCommsOrbitalAiMindDigest(state, { gridPowered: true });
  check(
    digestPowered.headline.includes('240W') &&
      digestPowered.orbitalTradeSummary.includes('in orbit') &&
      digestPowered.transportPodSummary.includes('2.25 Chemfuel/tile') &&
      digestPowered.plainText.length > 60,
    'AI Mind digest summarizes power draw, active orbital ship, and transport pods in plain English'
  );

  const digestBlackout = buildCommsOrbitalAiMindDigest(state, { gridPowered: false });
  check(
    digestBlackout.alerts.some((a) => a.includes('Power offline')),
    'Blackout AI Mind digest warns that Comms Console & Beacons are offline'
  );

  // Static determinism audit: 0 Math.random() in src/game/systems/commsOrbitalPods.ts
  const srcPath = path.resolve(process.cwd(), 'src/game/systems/commsOrbitalPods.ts');
  const srcText = fs.readFileSync(srcPath, 'utf8');
  check(
    !/Math\.random\b/.test(srcText),
    'Static audit: 0 Math.random() in src/game/systems/commsOrbitalPods.ts'
  );

  const passed = failures.length === 0;
  const summary = passed
    ? `${assertions} assertions passed (comms_console 200W, 4 rotating orbital ship archetypes 6-10d/2d window, allied calls 15 goodwill or 60 Silver, orbital_trade_beacon 40W r=7 strict conservation, zero-arbitrage proof across ${ORBITAL_ITEM_IDS.length} items x 4 ships x social 0..20, transport pods 2.25 Chemfuel/tile 150kg/1 colonist across Gift/Emergency Supply/Rapid Assault missions, lossless save ${saveBytes}B < 4KB, 0 Math.random)`
    : `${failures.length}/${assertions} assertions failed: ${failures.slice(0, 5).join(' | ')}`;

  return { passed, assertions, summary };
}

if (
  typeof process !== 'undefined' &&
  process.argv[1]?.includes('wave36CommsOrbitalPods')
) {
  runWave36CommsOrbitalPodsTests()
    .then((res) => {
      console.log(
        `${res.passed ? 'PASS' : 'FAIL'} [wave36CommsOrbitalPods]: ${res.summary}`
      );
      if (!res.passed) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
