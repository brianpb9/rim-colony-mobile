import fs from 'node:fs';
import path from 'node:path';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES } from '../src/game/constants';
import { stepSimulation } from '../src/game/engine';
import {
  buildLiveCommsStructure,
  callLiveAlliedFaction,
  getLiveAiMindStream,
  getLiveCommsOrbitalState,
  getLiveCommsOrbitalSummary,
  hailLiveOrbitalShip,
  launchLiveTransportPod,
  refuelLivePodLauncher,
  setLiveCommsOrbitalState,
  stepLiveRuntimeBridge,
  tradeLiveOrbitalItem,
} from '../src/game/liveRuntimeBridge';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import {
  ALLIED_CALL_GOODWILL_COST,
  ALLIED_CALL_SILVER_FEE,
  CHEMFUEL_PER_TILE,
  COMMS_STRUCTURE_CATALOG,
  ORBITAL_ITEM_CATALOG,
  calculatePodFuelCost,
  verifyOrbitalZeroArbitrage,
  type OrbitalItemId,
} from '../src/game/systems/commsOrbitalPods';
import type { GameState } from '../src/game/types';

function ensureTestLocalStorage(): () => void {
  const g = globalThis as unknown as { localStorage?: Storage };
  if (g.localStorage) return () => {};
  const map = new Map<string, string>();
  g.localStorage = {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
  return () => {
    delete g.localStorage;
  };
}

function makeWave37Colony(seed = 370101, day = 10, hour = 10): GameState {
  const s = createInitialGameState(
    `Wave37CommsPods-${seed}`,
    'temperate',
    'summer',
    'crashlanded',
    generateStartingCrew('crashlanded', false),
    [],
    false,
    false,
    true,
    false,
    seed
  );
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  s.day = day;
  s.hour = hour;
  s.season = 'summer';
  s.gameTime = day * SECONDS_PER_DAY + (hour / 24) * SECONDS_PER_DAY;
  s.speed = 1;
  s.nextEventAt = 1e9;
  s.weather = { type: 'clear', endsAt: 1e9 };
  s.groundItems = [];
  s.crashPods = [];
  s.projectiles = [];
  s.defense = undefined;
  s.pendingRaidNegotiation = null;
  s.pendingEvent = null;
  if (s.autonomy) s.autonomy.nextCheck = 1e9;

  s.resources.wood = 400;
  s.resources.stone = 200;
  s.resources.steel = 600;
  s.resources.meal = 80;
  s.resources.raw_food = 90;
  s.resources.medicine = 30;
  s.resources.silver = 3000;
  s.resources.component = 30;
  s.resources.chemfuel = 250;
  const extRes = s.resources as unknown as Record<string, number>;
  extRes.cloth = 100;
  extRes.plasteel = 40;
  extRes.gold = 40;

  for (let y = 0; y < s.height; y++) {
    for (let x = 0; x < s.width; x++) {
      const t = s.tiles[y][x];
      t.terrain = 'grass';
      t.natural = 'none';
      t.naturalHp = 0;
      t.cropGrowth = 0;
      t.crop = undefined;
      t.cropPlan = undefined;
      t.zone = 'none';
      t.designation = 'none';
      t.structure = null;
      t.blueprint = null;
      t.fire = 0;
      t.filth = 0;
    }
  }

  const cx = Math.floor(s.width / 2);
  const cy = Math.floor(s.height / 2);
  s.tiles[cy][cx].structure = {
    type: 'research_bench',
    hp: STRUCTURES.research_bench.maxHp,
    maxHp: STRUCTURES.research_bench.maxHp,
  };
  s.tiles[cy][cx + 1].structure = {
    type: 'solar_panel',
    hp: STRUCTURES.solar_panel.maxHp,
    maxHp: STRUCTURES.solar_panel.maxHp,
  };
  s.tiles[cy][cx + 2].structure = {
    type: 'battery',
    hp: STRUCTURES.battery.maxHp,
    maxHp: STRUCTURES.battery.maxHp,
    storedWh: 400,
  };

  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    p.x = cx + 0.5 + (i - 1) * 0.6;
    p.y = cy + 1.5;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.downed = false;
    p.dead = false;
    p.drafted = false;
    p.food = 90;
    p.rest = 88;
    p.joy = 72;
    p.social = 70;
    p.mood = 74;
    p.mentalBreakUntil = 0;
    p.illness = null;
    p.carrying = null;
    p.path = [];
    p.job = { type: 'idle', label: 'Idle' };
  }
  if (s.pawns[0]) {
    s.mayorId = s.pawns[0].id;
    s.pawns[0].isMayor = true;
    s.pawns[0].skills.intellectual = 8;
  }
  if (Array.isArray(s.factions)) {
    const outlander = s.factions.find((f) => f.id === 'outlander_union');
    if (outlander) outlander.goodwill = 82;
  }

  markGridDirty(s);
  return s;
}

export function runWave37LiveCommsPodsBridgeTests(): { assertions: number; detail: string } {
  const restoreLs = ensureTestLocalStorage();
  const createdSlotIds: string[] = [];
  let assertions = 0;

  const check = (cond: boolean, msg: string) => {
    assertions += 1;
    if (!cond) {
      throw new Error(`Wave 37 Live Comms & Pods Bridge failure: ${msg}`);
    }
  };

  try {
    // 1. Static audit: zero Math.random() in commsOrbitalPods.ts & Wave 37 bridge section
    const coreSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/systems/commsOrbitalPods.ts'),
      'utf8'
    );
    check(
      !coreSrc.includes('Math.random('),
      'commsOrbitalPods.ts must contain 0 Math.random() calls'
    );

    const bridgeSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/liveRuntimeBridge.ts'),
      'utf8'
    );
    const w37Idx = bridgeSrc.indexOf('Wave 37 Track 1 Live Wiring');
    const w37End = bridgeSrc.indexOf('// Public Entry Points', w37Idx);
    check(
      w37Idx > 0 && w37End > w37Idx,
      'liveRuntimeBridge.ts must contain Wave 37 Track 1 Live Wiring section'
    );
    const w37Section = bridgeSrc.slice(w37Idx, w37End);
    check(
      !w37Section.includes('Math.random('),
      'Wave 37 Live Comms & Pods bridge section must contain 0 Math.random() calls'
    );

    // Exhaustive mathematical zero-arbitrage proof
    const arbAudit = verifyOrbitalZeroArbitrage();
    check(
      arbAudit.valid && arbAudit.violations.length === 0 && arbAudit.minSpreadSilver >= 1,
      `Zero-arbitrage audit must pass with >=1 Silver spread (violations=${arbAudit.violations.length})`
    );

    // 2. Day 1-9 saves & runtime strictly untouched (lazy-init strictly Day 10+)
    const earlyCol = makeWave37Colony(370100, 1, 8);
    for (let d = 1; d <= 9; d++) {
      earlyCol.day = d;
      earlyCol.hour = 10;
      earlyCol.gameTime = d * SECONDS_PER_DAY + (10 / 24) * SECONDS_PER_DAY;
      stepLiveRuntimeBridge(earlyCol, 1 / 30);
    }
    const earlyAug = earlyCol as unknown as {
      livingExpansion?: { commsOrbital?: unknown };
      wave37CommsOrbital?: unknown;
    };
    check(
      earlyAug.livingExpansion?.commsOrbital === undefined &&
        earlyAug.wave37CommsOrbital === undefined,
      'Day 1-9 must NOT initialize or persist CommsOrbitalPodsState'
    );

    // Pure read-only accessors on Day 9 must NOT mutate GameState
    const earlyState = getLiveCommsOrbitalState(earlyCol);
    const earlySummary = getLiveCommsOrbitalSummary(earlyCol);
    check(
      earlyState.factions.length >= 3 && earlySummary.headline.length > 10,
      'Read-only accessors on Day 1-9 must synthesize deterministic state and summary'
    );
    check(
      earlyAug.livingExpansion?.commsOrbital === undefined &&
        earlyAug.wave37CommsOrbital === undefined,
      'Calling read-only wrappers on Day 1-9 must NOT mutate GameState'
    );

    // 3. Day 10+ automatic lazy initialization + Chronicle & Live AI Mind digest
    const col = makeWave37Colony(370101, 10, 10);
    stepLiveRuntimeBridge(col, 1 / 30);
    const colAug = col as unknown as {
      livingExpansion?: { commsOrbital?: { v?: number } };
      wave37CommsOrbital?: { v?: number };
    };
    check(
      colAug.livingExpansion?.commsOrbital?.v === 1 && colAug.wave37CommsOrbital?.v === 1,
      'Day 10 stepLiveRuntimeBridge must lazily persist compact livingExpansion.commsOrbital and mirror'
    );
    const st10 = getLiveCommsOrbitalState(col);
    check(
      st10.currentDay === 10 && st10.nextShipArrivalDay > 10,
      `Day 10 CommsOrbitalPodsState must initialize with scheduled next ship (day=${st10.currentDay}, next=${st10.nextShipArrivalDay})`
    );
    const aiMind10 = getLiveAiMindStream(col);
    check(
      aiMind10.thoughts.some((t) => t.actorId === 'comms_orbital_steward'),
      'Day 10 initialization must emit a Live AI Mind thought'
    );

    // 4. Build Comms Console, Orbital Trade Beacon, Pod Launcher & Transport Pod with real debits
    const steelBeforeFail = col.resources.steel;
    const failConsole = buildLiveCommsStructure(col, { id: 'comms_console', x: 10, y: 10 });
    check(!failConsole.ok, 'Building Comms Console without electricity tech must fail');
    check(col.resources.steel === steelBeforeFail, 'Failed build must NOT debit steel');

    col.research.unlocked.electricity = true;
    const steelBeforeBuild = col.resources.steel;
    const compBeforeBuild = col.resources.component ?? 0;
    const consoleRes = buildLiveCommsStructure(col, { id: 'comms_console', x: 10, y: 10 });
    const beaconRes = buildLiveCommsStructure(col, { id: 'orbital_trade_beacon', x: 12, y: 10 });
    check(
      consoleRes.ok && beaconRes.ok,
      'Comms Console and Orbital Trade Beacon must build once electricity is unlocked'
    );
    const expectedSteelCost =
      (COMMS_STRUCTURE_CATALOG.comms_console.buildCost.steel ?? 0) +
      (COMMS_STRUCTURE_CATALOG.orbital_trade_beacon.buildCost.steel ?? 0);
    const expectedCompCost =
      (COMMS_STRUCTURE_CATALOG.comms_console.buildCost.component ?? 0) +
      (COMMS_STRUCTURE_CATALOG.orbital_trade_beacon.buildCost.component ?? 0);
    check(
      col.resources.steel === steelBeforeBuild - expectedSteelCost &&
        (col.resources.component ?? 0) === compBeforeBuild - expectedCompCost,
      'Comms Console + Beacon builds must debit exact steel and components'
    );

    // Build 3 pod launchers + mount transport pods (passing transport_pods tech via unlockedTechs)
    const launcherUids: string[] = [];
    for (let i = 0; i < 3; i++) {
      const lRes = buildLiveCommsStructure(col, {
        id: 'pod_launcher',
        x: 15 + i * 2,
        y: 12,
        unlockedTechs: ['electricity', 'transport_pods'],
      });
      check(lRes.ok && Boolean(lRes.uid), `Pod Launcher #${i + 1} must build cleanly`);
      const pRes = buildLiveCommsStructure(col, {
        id: 'transport_pod',
        x: 15 + i * 2,
        y: 12,
        launcherUid: lRes.uid,
        unlockedTechs: ['electricity', 'transport_pods'],
      });
      check(pRes.ok, `Transport Pod #${i + 1} must mount onto ${lRes.uid}`);
      launcherUids.push(lRes.uid!);
    }

    // 5. Daily orbital trade ship rotation -> arrival -> hail -> zero-arbitrage buy/sell conservation
    const arrivalDay = getLiveCommsOrbitalState(col).nextShipArrivalDay;
    col.day = arrivalDay;
    col.hour = 10;
    col.gameTime = arrivalDay * SECONDS_PER_DAY + (10 / 24) * SECONDS_PER_DAY;
    stepLiveRuntimeBridge(col, 1 / 30);

    const stArrived = getLiveCommsOrbitalState(col);
    check(
      stArrived.activeShip !== null && stArrived.activeShip.arrivalDay === arrivalDay,
      `Orbital Trade Ship must enter orbit on Day ${arrivalDay}`
    );

    // Unpowered hail must fail cleanly
    const unpoweredHail = hailLiveOrbitalShip(col, { gridPowered: false });
    check(!unpoweredHail.ok, 'Hailing orbital ship while grid is unpowered must fail');

    // Powered hail succeeds with quotes
    const hailRes = hailLiveOrbitalShip(col);
    check(
      hailRes.ok && hailRes.ship !== null && hailRes.quotes.length > 0 && hailRes.remainingOrbitDays === 2,
      `Powered hail must succeed with quotes and 2-day orbit window (quotes=${hailRes.quotes.length})`
    );

    // Pick first traded item with stock >= 2 (component is traded by all 4 archetypes)
    const tradedQuote =
      hailRes.quotes.find((q) => q.itemId === 'component' && q.shipStock >= 2) ??
      hailRes.quotes.find((q) => q.shipStock >= 2)!;
    const itemId: OrbitalItemId = tradedQuote.itemId;
    check(
      tradedQuote.buyPrice > tradedQuote.sellPrice,
      `Quoted buyPrice (${tradedQuote.buyPrice}) must strictly exceed sellPrice (${tradedQuote.sellPrice})`
    );

    // Buy 2 units: verify exact Silver & item conservation in live s.resources + ship
    const extRes = col.resources as unknown as Record<string, number>;
    const silverBeforeBuy = col.resources.silver;
    const itemBeforeBuy = extRes[itemId] ?? 0;
    const shipBeforeBuy = getLiveCommsOrbitalState(col).activeShip!;
    const shipSilverBeforeBuy = shipBeforeBuy.silverReserve;
    const shipItemBeforeBuy = shipBeforeBuy.stock[itemId] ?? 0;

    const buyRes = tradeLiveOrbitalItem(col, { side: 'buy', itemId, qty: 2 });
    check(
      buyRes.ok && buyRes.receipt !== undefined && buyRes.conservation !== undefined,
      `Buying 2x ${itemId} from orbital ship must succeed (${buyRes.reason ?? ''})`
    );
    const shipAfterBuy = getLiveCommsOrbitalState(col).activeShip!;
    check(
      col.resources.silver === silverBeforeBuy - buyRes.receipt!.totalSilver &&
        (extRes[itemId] ?? 0) === itemBeforeBuy + 2,
      'Live s.resources must debit exact buy Silver and credit exact bought item qty'
    );
    check(
      col.resources.silver + shipAfterBuy.silverReserve === silverBeforeBuy + shipSilverBeforeBuy &&
        (extRes[itemId] ?? 0) + (shipAfterBuy.stock[itemId] ?? 0) === itemBeforeBuy + shipItemBeforeBuy,
      'Total Silver and total item count across colony + ship must be strictly conserved on buy'
    );

    // Immediately sell 2 units back: verify conservation & zero arbitrage (net Silver strictly decreases)
    const silverBeforeSell = col.resources.silver;
    const itemBeforeSell = extRes[itemId] ?? 0;
    const shipSilverBeforeSell = shipAfterBuy.silverReserve;
    const shipItemBeforeSell = shipAfterBuy.stock[itemId] ?? 0;

    const sellRes = tradeLiveOrbitalItem(col, { side: 'sell', itemId, qty: 2 });
    check(
      sellRes.ok && sellRes.receipt !== undefined,
      `Selling 2x ${itemId} back to orbital ship must succeed (${sellRes.reason ?? ''})`
    );
    const shipAfterSell = getLiveCommsOrbitalState(col).activeShip!;
    check(
      col.resources.silver === silverBeforeSell + sellRes.receipt!.totalSilver &&
        (extRes[itemId] ?? 0) === itemBeforeSell - 2,
      'Live s.resources must credit exact sell Silver and debit exact sold item qty'
    );
    check(
      col.resources.silver + shipAfterSell.silverReserve === silverBeforeSell + shipSilverBeforeSell &&
        (extRes[itemId] ?? 0) + (shipAfterSell.stock[itemId] ?? 0) === itemBeforeSell + shipItemBeforeSell,
      'Total Silver and total item count across colony + ship must be strictly conserved on sell'
    );
    check(
      col.resources.silver < silverBeforeBuy && (extRes[itemId] ?? 0) === itemBeforeBuy,
      `Buy->Sell round-trip must strictly lose Silver (zero arbitrage: before=${silverBeforeBuy}, after=${col.resources.silver})`
    );

    // 6. callLiveAlliedFaction: real 15 goodwill or 60 Silver escort fee (zero freebies)
    const silverBeforeCall = col.resources.silver;
    const gwBeforeCall = getLiveCommsOrbitalState(col).factions.find(
      (f) => f.id === 'outlander_union'
    )!.goodwill;

    const failNonAllied = callLiveAlliedFaction(col, {
      factionId: 'sable_guild',
      purpose: 'request_trade_caravan',
      paymentMethod: 'silver',
    });
    check(!failNonAllied.ok, 'Calling non-allied faction (goodwill < 75) must fail');
    check(col.resources.silver === silverBeforeCall, 'Failed allied call must NOT debit Silver');

    const callSilverRes = callLiveAlliedFaction(col, {
      factionId: 'iron_pact',
      purpose: 'request_trade_caravan',
      paymentMethod: 'silver',
    });
    check(
      callSilverRes.ok && col.resources.silver === silverBeforeCall - ALLIED_CALL_SILVER_FEE,
      `Allied call with silver must debit exact ${ALLIED_CALL_SILVER_FEE} Silver`
    );

    const callGwRes = callLiveAlliedFaction(col, {
      factionId: 'outlander_union',
      purpose: 'request_military_aid',
      paymentMethod: 'goodwill',
    });
    const gwAfterCall = getLiveCommsOrbitalState(col).factions.find(
      (f) => f.id === 'outlander_union'
    )!.goodwill;
    check(
      callGwRes.ok && gwAfterCall === gwBeforeCall - ALLIED_CALL_GOODWILL_COST,
      `Allied call with goodwill must deduct exact ${ALLIED_CALL_GOODWILL_COST} goodwill`
    );

    // 7. launchLiveTransportPod: real Chemfuel (2.25/tile) & cargo debits across all 3 mission kinds
    // Atomic rollback test: overloaded payload (> 150 kg) must NOT debit Chemfuel or cargo
    const fuelBeforeFailPod = col.resources.chemfuel ?? 0;
    const woodBeforeFailPod = col.resources.wood;
    const failOverload = launchLiveTransportPod(col, {
      launcherUid: launcherUids[0],
      kind: 'gift_pod',
      distanceTiles: 10,
      targetId: 'sable_guild',
      targetName: 'Sable Guild',
      cargo: { wood: 200 }, // 200 kg > 150 kg cap
    });
    check(!failOverload.ok, 'Overloaded Transport Pod (> 150 kg) must be rejected');
    check(
      (col.resources.chemfuel ?? 0) === fuelBeforeFailPod && col.resources.wood === woodBeforeFailPod,
      'Rejected Transport Pod launch must atomically preserve Chemfuel and cargo'
    );

    // Mission 1: Gift Pod (10 tiles = 22.5 Chemfuel, 20 meals = 160 Silver value -> +6 goodwill)
    const fuelBeforeGift = col.resources.chemfuel ?? 0;
    const mealBeforeGift = col.resources.meal;
    const sableGwBefore = getLiveCommsOrbitalState(col).factions.find(
      (f) => f.id === 'sable_guild'
    )!.goodwill;
    const giftRes = launchLiveTransportPod(col, {
      launcherUid: launcherUids[0],
      kind: 'gift_pod',
      distanceTiles: 10,
      targetId: 'sable_guild',
      targetName: 'Sable Guild',
      cargo: { meal: 20 },
    });
    const expectedGiftFuel = calculatePodFuelCost(10);
    check(
      giftRes.ok &&
        expectedGiftFuel === 22.5 &&
        giftRes.receipt?.chemfuelSpent === 22.5 &&
        (giftRes.giftGoodwillGain ?? 0) > 0,
      `Gift Pod must launch with exact 22.5 Chemfuel (2.25/tile x 10) and positive goodwill gain`
    );
    check(
      Math.abs((col.resources.chemfuel ?? 0) - (fuelBeforeGift - 22.5)) < 0.01 &&
        col.resources.meal === mealBeforeGift - 20,
      `Gift Pod must debit exact 22.5 Chemfuel and 20 meals from live s.resources`
    );
    const sableGwAfter = getLiveCommsOrbitalState(col).factions.find(
      (f) => f.id === 'sable_guild'
    )!.goodwill;
    check(
      sableGwAfter === sableGwBefore + (giftRes.giftGoodwillGain ?? 0),
      'Gift Pod must raise target faction goodwill'
    );

    // Mission 2: Emergency Supply Drop to Echo Sister City (pre-refueled via refuelLivePodLauncher)
    const fuelBeforePreRefuel = col.resources.chemfuel ?? 0;
    const preRefuel = refuelLivePodLauncher(col, launcherUids[1], 36); // 16 tiles * 2.25 = 36
    check(
      preRefuel.ok &&
        preRefuel.addedChemfuel === 36 &&
        Math.abs((col.resources.chemfuel ?? 0) - (fuelBeforePreRefuel - 36)) < 0.01,
      'refuelLivePodLauncher must debit exact 36 Chemfuel from s.resources.chemfuel'
    );
    const medBeforeDrop = col.resources.medicine;
    const supplyRes = launchLiveTransportPod(col, {
      launcherUid: launcherUids[1],
      kind: 'emergency_supply_drop',
      distanceTiles: 16,
      targetId: 'echo_haven',
      targetName: 'Echo Haven',
      cargo: { medicine: 6 },
    });
    check(
      supplyRes.ok &&
        supplyRes.emergencySupplyPayload !== undefined &&
        supplyRes.emergencySupplyPayload.loyaltyBoost > 0 &&
        col.resources.medicine === medBeforeDrop - 6 &&
        Math.abs((col.resources.chemfuel ?? 0) - (fuelBeforePreRefuel - 36)) < 0.01,
      'Emergency Supply Drop on pre-refueled launcher must not double-debit Chemfuel and must debit 6 medicine'
    );

    // Mission 3: Rapid Assault Drop-Pod (1 colonist + gear, 8 tiles = 18 Chemfuel)
    const fuelBeforeAssault = col.resources.chemfuel ?? 0;
    const assaultPawn = col.pawns[0];
    const assaultRes = launchLiveTransportPod(col, {
      launcherUid: launcherUids[2],
      kind: 'rapid_assault_pod',
      distanceTiles: 8,
      targetId: 'raid_iron_outpost',
      targetName: 'Iron Outpost',
      colonist: {
        colonistId: assaultPawn.id,
        colonistName: assaultPawn.name,
        gearMassKg: 18,
        combatRating: 16,
      },
      cargo: { meal: 4 },
      dropZoneX: 14,
      dropZoneY: 11,
    });
    check(
      assaultRes.ok &&
        assaultRes.rapidAssaultPayload?.colonist.colonistId === assaultPawn.id &&
        Math.abs((col.resources.chemfuel ?? 0) - (fuelBeforeAssault - 8 * CHEMFUEL_PER_TILE)) < 0.01,
      'Rapid Assault Drop-Pod must deploy colonist and debit exact 18 Chemfuel (8 * 2.25)'
    );

    // Advance 1 day: verify arriving Transport Pods settle + military aid ETA settles + Chronicle/AI Mind
    const nextDay = arrivalDay + 1;
    col.day = nextDay;
    col.hour = 10;
    col.gameTime = nextDay * SECONDS_PER_DAY + (10 / 24) * SECONDS_PER_DAY;
    stepLiveRuntimeBridge(col, 1 / 30);

    const mindAfterSettle = getLiveAiMindStream(col);
    check(
      mindAfterSettle.thoughts.some(
        (t) => t.actorId === 'comms_orbital_steward' && t.actionTaken.includes('touched down')
      ),
      'Daily bridge step must settle arriving Transport Pods and emit plain-English AI Mind digest'
    );

    // Advance past departure day: orbital ship must depart cleanly
    const departDay = arrivalDay + 2;
    col.day = departDay;
    col.hour = 10;
    col.gameTime = departDay * SECONDS_PER_DAY + (10 / 24) * SECONDS_PER_DAY;
    stepLiveRuntimeBridge(col, 1 / 30);
    check(
      getLiveCommsOrbitalState(col).activeShip === null,
      `Orbital Trade Ship must depart on Day ${departDay} after 2-day orbit window`
    );

    // 8. Compact payload strictly < 2 KB & Full Day-61 Autopilot Save strictly < 116 KB + lossless reload
    const autoCol = makeWave37Colony(370109, 61, 14);
    autoCol.colonyId = `wave37_comms_pods_save_${Date.now()}`;
    createdSlotIds.push(autoCol.colonyId);
    autoCol.research.unlocked.electricity = true;
    startHandsFree(autoCol);
    activateAutopilot(autoCol);

    stepLiveRuntimeBridge(autoCol, 1 / 30);
    buildLiveCommsStructure(autoCol, { id: 'comms_console', x: 8, y: 8 });
    buildLiveCommsStructure(autoCol, { id: 'orbital_trade_beacon', x: 10, y: 8 });
    const autoLauncher = buildLiveCommsStructure(autoCol, {
      id: 'pod_launcher',
      x: 12,
      y: 8,
      unlockedTechs: ['electricity', 'transport_pods'],
    });
    buildLiveCommsStructure(autoCol, {
      id: 'transport_pod',
      x: 12,
      y: 8,
      launcherUid: autoLauncher.uid,
      unlockedTechs: ['electricity', 'transport_pods'],
    });
    // Force an active ship in orbit and execute a trade + allied call + gift pod to stress-test save size
    const autoShipDay = getLiveCommsOrbitalState(autoCol).nextShipArrivalDay;
    const autoSeeded = getLiveCommsOrbitalState(autoCol);
    setLiveCommsOrbitalState(autoCol, { ...autoSeeded, nextShipArrivalDay: 61 });
    autoCol.day = 62;
    autoCol.gameTime = 62 * SECONDS_PER_DAY + (14 / 24) * SECONDS_PER_DAY;
    stepLiveRuntimeBridge(autoCol, 1 / 30);
    if (getLiveCommsOrbitalState(autoCol).activeShip) {
      hailLiveOrbitalShip(autoCol);
      tradeLiveOrbitalItem(autoCol, { side: 'buy', itemId: 'component', qty: 1 });
    }
    callLiveAlliedFaction(autoCol, {
      factionId: 'iron_pact',
      purpose: 'request_trade_caravan',
      paymentMethod: 'silver',
    });
    launchLiveTransportPod(autoCol, {
      launcherUid: autoLauncher.uid!,
      kind: 'gift_pod',
      distanceTiles: 10,
      targetId: 'sable_guild',
      targetName: 'Sable Guild',
      cargo: { meal: 10 },
    });

    for (let i = 0; i < 20; i++) {
      stepSimulation(autoCol, 0.25);
    }
    stopAutopilot(autoCol);

    const autoAug = autoCol as unknown as {
      livingExpansion?: { commsOrbital?: unknown };
    };
    const commsPayloadBytes = new TextEncoder().encode(
      JSON.stringify(autoAug.livingExpansion?.commsOrbital ?? {})
    ).length;
    check(
      commsPayloadBytes > 0 && commsPayloadBytes < 2048,
      `Compact livingExpansion.commsOrbital payload must stay strictly < 2 KB (got ${commsPayloadBytes} B, nextShip=${autoShipDay})`
    );

    const saveRes = saveGame(autoCol);
    check(saveRes.ok, `Day 61 Autopilot saveGame must succeed (${saveRes.error ?? ''})`);
    const saveKb = (saveRes.bytes ?? 0) / 1024;
    check(
      (saveRes.bytes ?? 0) < 116 * 1024,
      `Full Day 61 Autopilot save with Live CommsOrbital must stay strictly < 116 KB (got ${saveKb.toFixed(1)} KB)`
    );

    const reloaded = loadSaveSlot(autoCol.colonyId);
    check(reloaded !== null, 'loadSaveSlot must restore Day 61 Wave 37 colony');
    if (reloaded) {
      const rSt = getLiveCommsOrbitalState(reloaded);
      check(
        rSt.structures.length === 3 &&
          rSt.podMissions.length >= 1 &&
          rSt.factionCalls.length >= 1,
        `Reloaded save must losslessly preserve structures (${rSt.structures.length}), pod missions (${rSt.podMissions.length}), and faction calls (${rSt.factionCalls.length})`
      );
      reloaded.hour = 12;
      const rSummary = getLiveCommsOrbitalSummary(reloaded);
      check(
        rSummary.hasCommsConsole && rSummary.poweredBeaconCount === 1 && rSummary.zeroArbitrageValid,
        `Reloaded save must preserve powered Comms Console, Beacon, and zero-arbitrage validity (powered=${rSummary.gridPowered}, console=${rSummary.hasCommsConsole}, beacons=${rSummary.poweredBeaconCount}, zeroArb=${rSummary.zeroArbitrageValid}, hour=${reloaded.hour})`
      );
    }

    // 9. 30Hz === 60Hz Deterministic Parity crossing Day 10 -> Day 11 (with ship arrival & pod settlement)
    const runParity = (hz: 30 | 60) => {
      const pCol = makeWave37Colony(370999, 10, 22);
      pCol.research.unlocked.electricity = true;
      stepLiveRuntimeBridge(pCol, 1 / hz);
      buildLiveCommsStructure(pCol, { id: 'comms_console', x: 8, y: 8 });
      buildLiveCommsStructure(pCol, { id: 'orbital_trade_beacon', x: 10, y: 8 });
      const pLauncher = buildLiveCommsStructure(pCol, {
        id: 'pod_launcher',
        x: 12,
        y: 8,
        unlockedTechs: ['electricity', 'transport_pods'],
      });
      buildLiveCommsStructure(pCol, {
        id: 'transport_pod',
        x: 12,
        y: 8,
        launcherUid: pLauncher.uid,
        unlockedTechs: ['electricity', 'transport_pods'],
      });
      // Schedule next ship right on Day 11 so day rollover exercises both ship arrival & pod settlement
      const pSt = getLiveCommsOrbitalState(pCol);
      setLiveCommsOrbitalState(pCol, { ...pSt, nextShipArrivalDay: 11 });
      launchLiveTransportPod(pCol, {
        launcherUid: pLauncher.uid!,
        kind: 'gift_pod',
        distanceTiles: 10,
        targetId: 'sable_guild',
        targetName: 'Sable Guild',
        cargo: { meal: 10 },
      });

      const dt = 1 / hz;
      const totalSeconds = 20; // crosses 22:00 -> 02:00 next day (Day 10 -> Day 11)
      const ticks = totalSeconds * hz;
      for (let i = 0; i < ticks; i++) {
        stepSimulation(pCol, dt);
      }
      return {
        day: pCol.day,
        silver: pCol.resources.silver,
        chemfuel: pCol.resources.chemfuel,
        meal: pCol.resources.meal,
        st: getLiveCommsOrbitalState(pCol),
        summary: getLiveCommsOrbitalSummary(pCol),
      };
    };

    const r30 = runParity(30);
    const r60 = runParity(60);
    check(
      r30.day === r60.day &&
        r30.day >= 11 &&
        r30.silver === r60.silver &&
        r30.chemfuel === r60.chemfuel &&
        r30.meal === r60.meal,
      `30Hz vs 60Hz core day/resources must match bit-for-bit (d30=${r30.day}, d60=${r60.day})`
    );
    check(
      r30.st.activeShip !== null &&
        JSON.stringify(r30.st) === JSON.stringify(r60.st) &&
        JSON.stringify(r30.summary) === JSON.stringify(r60.summary),
      '30Hz vs 60Hz Wave 37 Live CommsOrbital states and summaries must match bit-for-bit'
    );

    const itemCount = Object.keys(ORBITAL_ITEM_CATALOG).length;
    return {
      assertions,
      detail: `Wave 37 live Comms, Orbital Trade & Transport Pods bridge verified (Day 1-9 untouched, Day 10+ lazy-init, ${itemCount} zero-arbitrage items, real Silver/item/Chemfuel 2.25/tile debits, allied calls, all 3 pod missions + next-day settlement, payload=${commsPayloadBytes}B < 2KB, full Day-61 save=${saveKb.toFixed(1)}KB < 116KB, 30Hz===60Hz parity, 0 Math.random()).`,
    };
  } finally {
    for (const id of createdSlotIds) {
      try {
        deleteSaveSlot(id);
      } catch {
        // ignore cleanup error
      }
    }
    restoreLs();
  }
}

if (process.argv[1]?.includes('wave37LiveCommsPodsBridge.test')) {
  const res = runWave37LiveCommsPodsBridgeTests();
  console.log(`PASS wave37LiveCommsPodsBridge (${res.assertions} assertions) — ${res.detail}`);
}
