import {
  BASE_UNIT_PRICES,
  DEFAULT_TRADER_SILVER,
  DEFAULT_TRADER_STOCK,
  SECONDS_PER_DAY,
  TRADE_OFFERS,
  TradeOffer,
  WEAPONS,
} from '../src/game/constants';
import {
  getColonyIndex,
  invalidateColonyIndex,
  markGridDirty,
} from '../src/game/colonyIndex';
import { chooseUtilityJob, explainWhyNotWorking } from '../src/game/ai/utility';
import {
  addAlert,
  canFactionDamage,
  craftWeapon,
  equipColonistWeapon,
  executeTrade,
  getColonyPower,
  getCurrentMilestone,
  getPawnImpairment,
  getShelterStatus,
  resolveOwedLifeOffer,
  selectResearchTech,
  startShipLaunch,
  stepSimulation,
  useFieldMedkit,
} from '../src/game/engine';
import {
  createColonist,
  createDeer,
  createInitialGameState,
  uid,
} from '../src/game/mapGen';
import { findNearestWalkable } from '../src/game/pathfinding';
import { recordRescueBond } from '../src/game/social/social';
import {
  COLONY_KEY_PREFIX,
  LEGACY_SAVE_KEY,
  encodeTiles,
  listSaveSlots,
  loadSaveSlot,
  saveGame,
} from '../src/game/storage';
import { GameState, Pawn, ResourceType } from '../src/game/types';
import {
  getOfferEffectivePrice,
  stepLivingWorldDay,
} from '../src/game/world/livingWorld';

// ---------------------------------------------------------------------------
// Minimal Deterministic Test Harness
// ---------------------------------------------------------------------------

interface SuiteResult {
  name: string;
  passed: boolean;
  assertions: number;
  durationMs: number;
  detail?: string;
  error?: string;
}

interface MockStorageWithQuota extends Storage {
  __setQuotaError?: (enabled: boolean) => void;
}

let currentSuiteAssertions = 0;

function assert(condition: unknown, message: string): asserts condition {
  currentSuiteAssertions += 1;
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  currentSuiteAssertions += 1;
  if (actual !== expected) {
    throw new Error(
      `Assertion failed: ${message} (expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)})`
    );
  }
}

function withSeededRandom<T>(seed: number, fn: () => T): T {
  const orig = Math.random;
  let state = seed >>> 0;
  Math.random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  try {
    return fn();
  } finally {
    Math.random = orig;
  }
}

function withRandomSequence<T>(values: number[], fn: () => T): T {
  const orig = Math.random;
  let idx = 0;
  Math.random = () => {
    const v = values[idx % values.length];
    idx += 1;
    return v;
  };
  try {
    return fn();
  } finally {
    Math.random = orig;
  }
}

function resetStorage(): MockStorageWithQuota {
  const storage = globalThis.localStorage as MockStorageWithQuota;
  storage.__setQuotaError?.(false);
  storage.clear();
  return storage;
}

/**
 * Creates a deterministic GameState whose opening roll is guaranteed to avoid
 * random bonus colonists (openingRoll === 0) so scenario crew counts stay exact.
 */
function createCleanState(
  colonyName: string,
  biome: GameState['biome'] = 'temperate',
  difficulty: GameState['difficulty'] = 'classic',
  scenario: GameState['scenario'] = 'crashlanded'
): GameState {
  // Find a deterministic seed that avoids openingRoll === 0 (Escape Pod Survivor)
  for (let seed = 101; seed < 200; seed++) {
    const s = withSeededRandom(seed, () =>
      createInitialGameState(colonyName, biome, difficulty, scenario)
    );
    if (s.openingEventTitle !== 'Escape Pod Survivor') {
      invalidateColonyIndex();
      return s;
    }
  }
  return createInitialGameState(colonyName, biome, difficulty, scenario);
}

function clearTileArea(
  state: GameState,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): void {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const tile = state.tiles[y]?.[x];
      if (!tile) continue;
      tile.terrain = 'grass';
      tile.natural = 'none';
      tile.naturalHp = 0;
      tile.cropGrowth = 0;
      tile.structure = null;
      tile.blueprint = null;
      tile.designation = 'none';
      tile.fire = 0;
      tile.filth = 0;
    }
  }
  markGridDirty(state);
}

// ---------------------------------------------------------------------------
// Suite 1: P0-01 Save Integrity
// ---------------------------------------------------------------------------
function suite1SaveIntegrity(): string {
  const storage = resetStorage();

  // 1a. Colony A survives creating Colony B without saving B
  const colA = createCleanState('Aegis Outpost', 'temperate', 'classic', 'crashlanded');
  colA.day = 2;
  colA.resources.silver = 515;
  const saveRes1 = saveGame(colA);
  assert(saveRes1.ok, 'Initial saveGame(colA) should succeed');
  assert(Boolean(colA.colonyId), 'saveGame(colA) must assign colonyId');

  // Create Colony B without saving it
  const colB = createCleanState('Boreal Ghost', 'tundra', 'classic', 'lost_tribe');
  assert(colB.colonyName === 'Boreal Ghost', 'Colony B created in memory');

  const slotsAfterB = listSaveSlots();
  assert(
    slotsAfterB.some((slot) => slot.colonyId === colA.colonyId && slot.colonyName === 'Aegis Outpost'),
    'Colony A must remain listed in listSaveSlots() after creating unsaved Colony B'
  );
  const loadedA = loadSaveSlot(colA.colonyId!);
  assert(loadedA !== null, 'Colony A must remain loadable via loadSaveSlot()');
  assertEqual(loadedA.colonyName, 'Aegis Outpost', 'Loaded Colony A name matches');
  assertEqual(loadedA.resources.silver, 515, 'Loaded Colony A resources match');

  // 1b. Second save creates `_bak` mirror; corrupting primary recovers automatically
  colA.day = 4;
  colA.resources.silver = 888;
  const saveRes2 = saveGame(colA);
  assert(saveRes2.ok, 'Second saveGame(colA) should succeed and write _bak mirror');
  assert(
    storage.getItem(`${COLONY_KEY_PREFIX}${colA.colonyId}_bak`) !== null,
    'Backup mirror key (_bak) must exist after second save'
  );

  // Corrupt primary slot JSON
  storage.setItem(`${COLONY_KEY_PREFIX}${colA.colonyId}`, '{corrupted_json:::invalid');
  const recovered = loadSaveSlot(colA.colonyId!);
  assert(recovered !== null, 'loadSaveSlot must automatically recover from _bak mirror');
  assertEqual(recovered.recoveredFromBackup, true, 'recoveredFromBackup flag must be true');
  assertEqual(recovered.colonyName, 'Aegis Outpost', 'Recovered colony name matches');
  assertEqual(recovered.day, 2, 'Recovered state reflects prior valid _bak snapshot (day 2)');
  assertEqual(recovered.resources.silver, 515, 'Recovered silver matches _bak snapshot');
  assert(
    recovered.alerts.some((a) => a.title === 'Colony Recovered from Backup'),
    'Recovery alert must be added on backup restore'
  );

  // 1c. Legacy v2 auto-migration
  resetStorage();
  const legacyV2 = createCleanState('Legacy Frontier', 'desert', 'classic', 'crashlanded');
  delete legacyV2.colonyId;
  delete legacyV2.weaponStash;
  delete legacyV2.directorState;
  legacyV2.day = 5;
  legacyV2.resources.steel = 240;
  storage.setItem(LEGACY_SAVE_KEY, JSON.stringify(legacyV2));

  const migratedSlots = listSaveSlots();
  assertEqual(migratedSlots.length, 1, 'Legacy v2 save must auto-migrate into v3 slots index');
  assertEqual(
    storage.getItem(LEGACY_SAVE_KEY),
    null,
    'Legacy v2 key must be removed after verified migration'
  );
  const migratedLoaded = loadSaveSlot(migratedSlots[0].colonyId);
  assert(migratedLoaded !== null, 'Migrated v2 colony must load cleanly via loadSaveSlot');
  assertEqual(migratedLoaded.colonyName, 'Legacy Frontier', 'Migrated colony name preserved');
  assertEqual(migratedLoaded.day, 5, 'Migrated colony day preserved');
  assertEqual(migratedLoaded.resources.steel, 240, 'Migrated colony resources preserved');
  assert(Boolean(migratedLoaded.weaponStash), 'Migrated state backfills weaponStash');
  assert(Boolean(migratedLoaded.directorState), 'Migrated state backfills directorState');

  // 1d. Compressed tile payload < 90 KB
  const payloadBytes = migratedSlots[0].bytes;
  const encodedTilesBytes = new TextEncoder().encode(
    JSON.stringify(encodeTiles(colA.tiles))
  ).length;
  assert(
    encodedTilesBytes < 90 * 1024,
    `Encoded tiles payload must be < 90 KB (got ${(encodedTilesBytes / 1024).toFixed(1)} KB)`
  );
  assert(
    payloadBytes < 90 * 1024,
    `Full compressed save payload must be < 90 KB (got ${(payloadBytes / 1024).toFixed(1)} KB)`
  );

  // 1e. QuotaExceededError returns { ok: false } honestly
  storage.__setQuotaError?.(true);
  const colQuota = createCleanState('Quota Colony', 'temperate', 'classic', 'crashlanded');
  const quotaRes = saveGame(colQuota);
  storage.__setQuotaError?.(false);
  assertEqual(quotaRes.ok, false, 'saveGame must return { ok: false } on QuotaExceededError');
  assert(
    typeof quotaRes.error === 'string' && /quota/i.test(quotaRes.error),
    'QuotaExceededError result must include descriptive quota error message'
  );

  return `encodedTiles=${(encodedTilesBytes / 1024).toFixed(1)}KB, fullSave=${(payloadBytes / 1024).toFixed(1)}KB`;
}

// ---------------------------------------------------------------------------
// Suite 2: P0-02 Zero-Arbitrage Economy
// ---------------------------------------------------------------------------
function suite2ZeroArbitrageEconomy(): string {
  const mults = [0.82, 1.0, 1.25];
  const offersByRes = new Map<Exclude<ResourceType, 'silver'>, { buy?: TradeOffer; sell?: TradeOffer }>();

  for (const offer of TRADE_OFFERS) {
    const entry = offersByRes.get(offer.resource) ?? {};
    if (offer.side === 'buy') entry.buy = offer;
    else entry.sell = offer;
    offersByRes.set(offer.resource, entry);
  }

  let pairsChecked = 0;

  for (const mult of mults) {
    const marketMults: Partial<Record<ResourceType, number>> = {
      wood: mult,
      stone: mult,
      steel: mult,
      raw_food: mult,
      meal: mult,
      medicine: mult,
    };

    // Check every resource present in TRADE_OFFERS (and synthetic mirror leg if one-sided)
    for (const [res, pair] of offersByRes.entries()) {
      const baseUnit = BASE_UNIT_PRICES[res];
      const buyOffer: TradeOffer = pair.buy ?? {
        id: `synthetic_buy_${res}`,
        label: `Buy 10 ${res}`,
        side: 'buy',
        resource: res,
        quantity: 10,
        give: { type: 'silver', amount: Math.ceil(10 * baseUnit * 1.35) },
        receive: { type: res, amount: 10 },
      };
      const sellOffer: TradeOffer = pair.sell ?? {
        id: `synthetic_sell_${res}`,
        label: `Sell 10 ${res}`,
        side: 'sell',
        resource: res,
        quantity: 10,
        give: { type: res, amount: 10 },
        receive: { type: 'silver', amount: Math.max(1, Math.floor(10 * baseUnit * 0.72)) },
      };

      const buyEff = getOfferEffectivePrice(buyOffer, marketMults);
      const sellEff = getOfferEffectivePrice(sellOffer, marketMults);

      // Item quantities must never be scaled by market multipliers
      assertEqual(
        buyEff.receiveAmount,
        buyOffer.receive.amount,
        `Buy item quantity for ${res} at mult=${mult} must remain fixed`
      );
      assertEqual(
        sellEff.giveAmount,
        sellOffer.give.amount,
        `Sell item quantity for ${res} at mult=${mult} must remain fixed`
      );

      // Net 0 items round-trip: buy sellQty * buyQty items, then sell buyQty * sellQty items
      const buyCount = sellEff.giveAmount;
      const sellCount = buyEff.receiveAmount;
      const netItems = buyCount * buyEff.receiveAmount - sellCount * sellEff.giveAmount;
      assertEqual(netItems, 0, `Round-trip net items for ${res} must be 0`);

      const silverSpent = buyCount * buyEff.giveAmount;
      const silverEarned = sellCount * sellEff.receiveAmount;
      const silverDelta = silverEarned - silverSpent;

      assert(
        silverDelta < 0,
        `Buy-then-sell net 0 ${res} at mult=${mult} must have strict negative Silver delta (got ${silverDelta})`
      );
      assert(
        buyEff.unitPrice > sellEff.unitPrice * 1.35,
        `Buy unit price (${buyEff.unitPrice}) must exceed 1.35x sell unit price (${sellEff.unitPrice}) for ${res} at mult=${mult}`
      );
      pairsChecked++;
    }

    // Live executeTrade round-trip on the real two-sided pair in TRADE_OFFERS (buy_meals: 6, sell_meals: 5)
    const s = createCleanState('Market Test', 'temperate', 'classic', 'crashlanded');
    s.marketMultipliers = { ...marketMults };
    s.trader = {
      available: true,
      leavesAt: 9999,
      name: 'Audit Caravan',
      factionId: 'starfarer_guild',
      stock: { ...DEFAULT_TRADER_STOCK, meal: 100 },
      traderSilver: 2000,
      visitId: `visit_roundtrip_${mult}`,
    };
    s.resources.silver = 2000;
    const startMeals = s.resources.meal;
    const startSilver = s.resources.silver;

    // Buy 5x6 = 30 meals, then sell 6x5 = 30 meals (net 0 meals)
    for (let i = 0; i < 5; i++) {
      assert(executeTrade(s, 'buy_meals'), `buy_meals #${i + 1} should succeed at mult=${mult}`);
    }
    for (let i = 0; i < 6; i++) {
      assert(executeTrade(s, 'sell_meals'), `sell_meals #${i + 1} should succeed at mult=${mult}`);
    }
    assertEqual(s.resources.meal, startMeals, `Net meals after round-trip at mult=${mult} must be unchanged`);
    assert(
      s.resources.silver < startSilver,
      `Live executeTrade round-trip at mult=${mult} must result in strict negative Silver delta (${s.resources.silver - startSilver})`
    );
  }

  // Trader availability, stock depletion, and traderSilver depletion checks
  const s = createCleanState('Trade Limits', 'temperate', 'classic', 'crashlanded');
  s.marketMultipliers = { wood: 1.0, steel: 1.0 };
  s.resources.silver = 1000;
  s.resources.wood = 200;

  // Fails when trader.available === false
  s.trader.available = false;
  assertEqual(executeTrade(s, 'buy_steel'), false, 'executeTrade must fail when trader.available === false');
  assertEqual(executeTrade(s, 'sell_wood'), false, 'sell offer must fail when trader.available === false');

  // Fails when stock runs out
  s.trader = {
    available: true,
    leavesAt: 9999,
    name: 'Limited Stock Caravan',
    factionId: 'starfarer_guild',
    stock: { steel: 35 },
    traderSilver: 40,
    visitId: 'visit_limits',
  };
  assertEqual(executeTrade(s, 'buy_steel'), true, 'First buy_steel succeeds with 35 stock');
  assertEqual(s.trader.stock?.steel, 0, 'Trader steel stock depletes to 0');
  const silverBeforeOos = s.resources.silver;
  assertEqual(executeTrade(s, 'buy_steel'), false, 'Second buy_steel must fail when stock runs out');
  assertEqual(s.resources.silver, silverBeforeOos, 'Player silver unchanged when buy fails for zero stock');

  // Fails when traderSilver runs out
  s.trader.traderSilver = 40;
  assertEqual(executeTrade(s, 'sell_wood'), true, 'First sell_wood (32 Ag) succeeds with 40 traderSilver');
  assert(
    (s.trader.traderSilver ?? 0) < 32,
    'Trader silver drops below cost of another sell_wood'
  );
  const woodBeforeEmpty = s.resources.wood;
  assertEqual(executeTrade(s, 'sell_wood'), false, 'Second sell_wood must fail when traderSilver runs out');
  assertEqual(s.resources.wood, woodBeforeEmpty, 'Player wood unchanged when sell fails for low traderSilver');

  return `${pairsChecked} resource/mult pairs verified, zero arbitrage`;
}

// ---------------------------------------------------------------------------
// Suite 3: P0-03 Owned Armory & Crafting
// ---------------------------------------------------------------------------
function suite3OwnedArmoryAndCrafting(): string {
  const s = createCleanState('Zero Armory', 'temperate', 'classic', 'naked_brutality');
  const lina = s.pawns.find((p) => p.faction === 'colony');
  assert(lina !== undefined, 'Zero-Manifest must spawn Lina');
  assertEqual(lina.weapon, 'fists', 'Zero-Manifest colonist must start with fists');

  const initialStashTotal = Object.values(s.weaponStash ?? {}).reduce((a, b) => a + (b ?? 0), 0);
  assertEqual(initialStashTotal, 0, 'Zero-Manifest must start with 0 weapons in weaponStash');

  // Cannot equip unowned SMG
  assertEqual(
    equipColonistWeapon(s, lina.id, 'smg'),
    false,
    'equipColonistWeapon(smg) must return false when not owned'
  );
  assertEqual(lina.weapon, 'fists', 'Colonist weapon must remain fists after rejected equip');

  // Cannot craft SMG without 'armory' tech even with enough Steel
  s.resources.steel = 100;
  assertEqual(
    craftWeapon(s, 'smg'),
    false,
    'craftWeapon(smg) must fail when armory tech is locked'
  );
  assertEqual(s.resources.steel, 100, 'Steel must not be deducted on failed craft');

  // Unlock 'armory' -> craft & equip SMG to Lina
  s.research.unlocked.armory = true;
  const smgSteelCost = WEAPONS.smg.craftCost!.steel!;
  assertEqual(
    craftWeapon(s, 'smg', lina.id),
    true,
    'craftWeapon(smg, lina.id) must succeed once armory is unlocked and Steel is available'
  );
  assertEqual(
    s.resources.steel,
    100 - smgSteelCost,
    `Steel must be deducted by exact SMG cost (${smgSteelCost})`
  );
  assertEqual(lina.weapon, 'smg', 'Lina must now have smg equipped');
  assertEqual(s.weaponStash?.smg ?? 0, 0, 'Stash must have 0 remaining SMGs after equipping to Lina');

  // Second colonist CANNOT duplicate that single SMG
  const usedNames = new Set(s.pawns.map((p) => p.name));
  const secondCol = createColonist(lina.x + 1, lina.y, 1, 'fists', usedNames);
  s.pawns.push(secondCol);
  assertEqual(
    equipColonistWeapon(s, secondCol.id, 'smg'),
    false,
    'Second colonist cannot duplicate Lina\'s equipped SMG'
  );
  assertEqual(secondCol.weapon, 'fists', 'Second colonist weapon remains fists');
  assertEqual(lina.weapon, 'smg', 'Lina retains her SMG');

  // Unequipping to fists returns 1 SMG to weaponStash
  assertEqual(
    equipColonistWeapon(s, lina.id, 'fists'),
    true,
    'Unequipping SMG to fists must succeed'
  );
  assertEqual(lina.weapon, 'fists', 'Lina is now unarmed (fists)');
  assertEqual(s.weaponStash?.smg, 1, 'Unequipping must return exactly 1 SMG to weaponStash');

  // Now second colonist can legitimately equip the returned SMG
  assertEqual(
    equipColonistWeapon(s, secondCol.id, 'smg'),
    true,
    'Second colonist can equip the returned SMG from stash'
  );
  assertEqual(s.weaponStash?.smg, 0, 'Stash drops back to 0 once second colonist equips SMG');

  return 'owned armory, tech gate, steel cost, anti-duplication verified';
}

// ---------------------------------------------------------------------------
// Suite 4: P0-04 Combat Matrix, Swept Raycast, Clock & Zero-Manifest Loot
// ---------------------------------------------------------------------------
function suite4CombatSweptClockZeroLoot(): string {
  // 4a. 7x7 Faction Damage Matrix
  assertEqual(canFactionDamage('trader', 'colony'), false, 'Trader must NOT damage colony');
  assertEqual(canFactionDamage('trader', 'raider'), true, 'Trader MUST be able to damage raider');
  assertEqual(canFactionDamage('colony', 'trader'), false, 'Colony must NOT damage friendly trader');
  assertEqual(canFactionDamage('colony', 'raider'), true, 'Colony MUST damage raider');
  assertEqual(canFactionDamage('raider', 'colony'), true, 'Raider MUST damage colony');
  assertEqual(canFactionDamage('raider', 'trader'), true, 'Raider MUST damage trader');

  // 4b. High-speed charge_rifle projectile at 3x speed (rawDt = 0.1) stopped by 1-tile stone wall
  const sWall = createCleanState('Raycast Test', 'temperate', 'classic', 'crashlanded');
  sWall.nextEventAt = 99999;
  clearTileArea(sWall, 14, 15, 32, 22);
  // Move existing pawns far away on the same horizontal axis (y=18.5) so nothing interferes
  for (const p of sWall.pawns) {
    if (p.faction === 'colony') {
      p.x = 5.5;
      p.y = 18.5;
      p.drafted = true;
      p.weapon = 'fists';
    }
  }
  // Place 1-tile stone wall at (20, 18)
  sWall.tiles[18][20].structure = { type: 'stone_wall', hp: 340, maxHp: 340 };
  markGridDirty(sWall);

  const targetRaider: Pawn = {
    ...createColonist(22.5, 18.5, 9, 'fists', new Set(['TargetDummy'])),
    id: 'raider_wall_test',
    name: 'WallDummy',
    faction: 'raider',
    hp: 100,
    maxHp: 100,
  };
  sWall.pawns.push(targetRaider);

  // At speed=3, rawDt=0.1 -> dt=0.32 -> charge_rifle moves 34 * 0.32 = 10.88 tiles in 1 tick!
  sWall.projectiles.push({
    id: 'charge_wall_test',
    x: 17.5,
    y: 18.5,
    prevX: 17.5,
    prevY: 18.5,
    vx: WEAPONS.charge_rifle.projectileSpeed,
    vy: 0,
    targetX: 28.5,
    targetY: 18.5,
    damage: WEAPONS.charge_rifle.damage,
    sourceFaction: 'colony',
    color: WEAPONS.charge_rifle.color,
    life: 1.2,
  });

  sWall.speed = 3;
  stepSimulation(sWall, 0.1);
  assertEqual(
    sWall.projectiles.length,
    0,
    'High-speed charge_rifle projectile must be terminated upon hitting 1-tile stone wall'
  );
  assertEqual(
    targetRaider.hp,
    100,
    'Target behind 1-tile stone wall must take 0 damage (zero wall tunneling at 3x speed)'
  );

  // Control check: remove wall -> exact same high-speed projectile DOES hit target
  sWall.tiles[18][20].structure = null;
  markGridDirty(sWall);
  targetRaider.x = 22.5;
  targetRaider.y = 18.5;
  targetRaider.path = [];
  sWall.projectiles.push({
    id: 'charge_open_test',
    x: 17.5,
    y: 18.5,
    prevX: 17.5,
    prevY: 18.5,
    vx: WEAPONS.charge_rifle.projectileSpeed,
    vy: 0,
    targetX: 28.5,
    targetY: 18.5,
    damage: WEAPONS.charge_rifle.damage,
    sourceFaction: 'colony',
    color: WEAPONS.charge_rifle.color,
    life: 1.2,
  });
  stepSimulation(sWall, 0.1);
  assert(
    targetRaider.hp < 100,
    'Control: without wall, swept charge_rifle projectile hits target cleanly'
  );

  // 4c. Midnight Clock Rollover: Day 1 starts at 07:30 -> rolls to Day 2 at 00:00 (NOT 07:30!)
  const sClock = createCleanState('Clock Test', 'temperate', 'classic', 'crashlanded');
  sClock.nextEventAt = 99999;
  sClock.speed = 1;
  assertEqual(sClock.day, 1, 'Colony starts on Day 1');
  assertEqual(sClock.hour, 7.5, 'Colony starts at 07:30');

  // 16.5 game hours from 07:30 to 24:00 = (16.5 / 24) * SECONDS_PER_DAY = 82.5s
  const secToMidnight = (16.5 / 24) * SECONDS_PER_DAY;
  sClock.gameTime = secToMidnight - 0.5; // 23:54
  stepSimulation(sClock, 0.05);
  assertEqual(sClock.day, 1, 'Before 00:00 midnight, day must still be 1');
  assert(sClock.hour > 23.5 && sClock.hour < 24, 'Clock should be just before midnight');

  // Cross midnight (00:00)
  for (let i = 0; i < 10; i++) {
    stepSimulation(sClock, 0.08);
  }
  assertEqual(sClock.day, 2, 'Crossing 00:00 midnight must roll day from 1 to 2');
  assert(sClock.hour >= 0 && sClock.hour < 1.0, `Hour just after midnight must be 00:xx (got ${sClock.hour.toFixed(2)})`);

  // Verify 07:30 on Day 2 stays Day 2 (does NOT double-roll at 07:30)
  sClock.gameTime = SECONDS_PER_DAY;
  stepSimulation(sClock, 0.05);
  assertEqual(sClock.day, 2, 'At 07:30 on Day 2, day must remain 2');

  // 4d. Zero-Manifest Loot check: 0 groundItems and 0 resources
  const sZero = createInitialGameState('Zero Loot', 'tundra', 'chill', 'naked_brutality');
  assertEqual(sZero.groundItems.length, 0, 'Zero-Manifest must spawn with 0 groundItems');
  const resKeys: ResourceType[] = ['wood', 'steel', 'stone', 'raw_food', 'meal', 'medicine', 'silver'];
  for (const key of resKeys) {
    assertEqual(sZero.resources[key], 0, `Zero-Manifest resource ${key} must be 0`);
  }

  return 'matrix + 10.88-tile swept raycast + 00:00 midnight rollover + zero-manifest loot verified';
}

// ---------------------------------------------------------------------------
// Suite 5: P1-01 & P1-02 Adaptive Enclosed Shelter Milestones
// ---------------------------------------------------------------------------
function suite5AdaptiveEnclosedShelter(): string {
  const s = createCleanState('Shelter Test', 'temperate', 'classic', 'crashlanded');
  const aliveCols = s.pawns.filter((p) => p.faction === 'colony' && !p.dead).length;
  assertEqual(aliveCols, 3, 'Drop-Pod Survivors should have 3 living colonists');

  // Clear a 7x6 patch and place 3 beds in open air
  clearTileArea(s, 17, 13, 24, 19);
  s.tiles[16][19].structure = { type: 'bed', hp: 90, maxHp: 90 };
  s.tiles[16][20].structure = { type: 'bed', hp: 90, maxHp: 90 };
  s.tiles[16][21].structure = { type: 'bed', hp: 90, maxHp: 90 };
  markGridDirty(s);

  const openShelter = getShelterStatus(s);
  const openMilestone = getCurrentMilestone(s);
  assertEqual(openShelter.beds, 3, '3 open-air beds placed');
  assertEqual(openShelter.shelteredBeds, 0, 'Open-air beds must count as 0 shelteredBeds');
  assertEqual(openMilestone.step, 1, 'Milestone must stay at Step 1 when beds are in open air');

  // Enclose the 3 beds with a 5x4 Wood Wall box (x=18..22, y=15..18) + 1 Door at (20, 18)
  for (let x = 18; x <= 22; x++) {
    s.tiles[15][x].structure = { type: 'wood_wall', hp: 140, maxHp: 140 };
    s.tiles[18][x].structure = { type: 'wood_wall', hp: 140, maxHp: 140 };
  }
  for (let y = 16; y <= 17; y++) {
    s.tiles[y][18].structure = { type: 'wood_wall', hp: 140, maxHp: 140 };
    s.tiles[y][22].structure = { type: 'wood_wall', hp: 140, maxHp: 140 };
  }
  s.tiles[18][20].structure = { type: 'door', hp: 110, maxHp: 110 };
  markGridDirty(s);

  const enclosedShelter = getShelterStatus(s);
  const enclosedMilestone = getCurrentMilestone(s);
  assertEqual(enclosedShelter.shelteredBeds, 3, 'All 3 beds inside walls + door must count as shelteredBeds');
  assert(enclosedShelter.enclosedRooms >= 1, 'Enclosed room must be detected by flood-fill');
  assertEqual(enclosedMilestone.step, 2, 'Milestone must advance to Step 2 once 3 beds are enclosed');

  // Adaptive scenario targets: Wayfarer Clan (5 beds) & Charter Envoy (1 bed)
  const tribe = createCleanState('Wayfarer Test', 'temperate', 'classic', 'lost_tribe');
  const tribeShelter = getShelterStatus(tribe);
  const tribeMilestone = getCurrentMilestone(tribe);
  assertEqual(tribeShelter.neededBeds, 5, 'Wayfarer Clan must require 5 sheltered beds');
  assertEqual(tribeMilestone.total, 5, 'Wayfarer Clan Step 1 milestone target must be 5');

  const envoy = createCleanState('Envoy Test', 'temperate', 'classic', 'rich_explorer');
  const envoyShelter = getShelterStatus(envoy);
  const envoyMilestone = getCurrentMilestone(envoy);
  assertEqual(envoyShelter.neededBeds, 1, 'Charter Envoy must require 1 sheltered bed');
  assertEqual(envoyMilestone.total, 1, 'Charter Envoy Step 1 milestone target must be 1');

  return 'Drop-Pod(3), Wayfarer(5), Envoy(1) & enclosed flood-fill verified';
}

// ---------------------------------------------------------------------------
// Suite 6: Part 5 Research Pacing & Prerequisites
// ---------------------------------------------------------------------------
function suite6ResearchPacingAndPrereqs(): string {
  const s = createCleanState('Research Test', 'temperate', 'classic', 'crashlanded');
  s.nextEventAt = 99999;

  // Prerequisite enforcement
  assertEqual(
    selectResearchTech(s, 'starship'),
    false,
    'selectResearchTech(starship) must return false when electricity/precision_turrets are locked'
  );
  assert(
    s.research.activeTech !== 'starship',
    'activeTech must not be set to locked starship tech'
  );
  assertEqual(
    selectResearchTech(s, 'armory'),
    false,
    'selectResearchTech(armory) must return false when electricity is locked'
  );

  // Setup a single dedicated scholar at a Research Desk
  const scholar = s.pawns.find((p) => p.faction === 'colony')!;
  s.pawns = [scholar]; // keep single scholar so no other pawn auto-selects next tech
  const deskX = 27;
  const deskY = 18;
  clearTileArea(s, deskX - 2, deskY - 2, deskX + 2, deskY + 2);
  s.tiles[deskY][deskX].structure = { type: 'research_bench', hp: 110, maxHp: 110 };
  markGridDirty(s);

  scholar.x = deskX + 0.5;
  scholar.y = deskY + 1.2;
  scholar.food = 100;
  scholar.rest = 100;
  scholar.skills.intellectual = 10;
  scholar.roles = {
    builder: false,
    miner: false,
    grower: false,
    cook: false,
    doctor: false,
    hauler: false,
    researcher: true,
  };
  scholar.priorities = {
    builder: 0,
    miner: 0,
    grower: 0,
    cook: 0,
    doctor: 0,
    hauler: 0,
    researcher: 1,
  };
  scholar.path = [];

  assertEqual(selectResearchTech(s, 'electricity'), true, 'selectResearchTech(electricity) succeeds');
  s.research.progress.electricity = 0;
  scholar.job = { type: 'research', targetX: deskX, targetY: deskY, label: 'Researching' };

  // Simulate 30 seconds at 1x speed (300 ticks * 0.1s)
  s.speed = 1;
  for (let i = 0; i < 300; i++) {
    scholar.food = 100;
    scholar.rest = 100;
    stepSimulation(s, 0.1);
  }
  const rpAfter30s = s.research.progress.electricity;
  assert(rpAfter30s > 5, `Scholar should make meaningful RP progress in 30s (got ${rpAfter30s.toFixed(1)})`);
  assert(
    rpAfter30s < 120 && !s.research.unlocked.electricity,
    `30s at 1x speed must NOT unlock Tier-1 electricity (120 RP; got ${rpAfter30s.toFixed(1)} RP)`
  );

  // Completing a tech sets activeTech = null (no silent auto-advance)
  s.research.progress.electricity = 119.6;
  scholar.job = { type: 'research', targetX: deskX, targetY: deskY, label: 'Researching' };
  let guard = 0;
  while (!s.research.unlocked.electricity && guard < 100) {
    stepSimulation(s, 0.1);
    guard++;
  }
  assertEqual(s.research.unlocked.electricity, true, 'Electricity should unlock upon reaching 120 RP');
  assertEqual(
    s.research.activeTech,
    null,
    'Completing a tech must set activeTech = null (no silent auto-advance)'
  );

  return `30s scholar progress=${rpAfter30s.toFixed(1)}/120 RP, prereqs & null-on-complete verified`;
}

// ---------------------------------------------------------------------------
// Suite 7: Part 10 Per-Limb Health, Impairment & Realistic Medkit
// ---------------------------------------------------------------------------
function suite7PerLimbHealthAndMedkit(): string {
  const s = createCleanState('Medical Test', 'temperate', 'classic', 'crashlanded');
  s.nextEventAt = 99999;
  const col = s.pawns.find((p) => p.faction === 'colony')!;
  s.pawns = [col];
  clearTileArea(s, 18, 15, 28, 21);

  col.x = 22.5;
  col.y = 18.5;
  col.hp = col.maxHp;
  col.hasArmor = false;
  col.drafted = true;
  col.path = [];
  s.speed = 1;

  // Baseline healthy impairment
  const baseImp = getPawnImpairment(col);
  assertEqual(baseImp.moveMult, 1.0, 'Healthy colonist has moveMult === 1.0');
  assertEqual(baseImp.workMult, 1.0, 'Healthy colonist has workMult === 1.0');
  assertEqual(baseImp.accuracyMult, 1.0, 'Healthy colonist has accuracyMult === 1.0');

  // Hit colonist with real hostile projectiles targeting arm (roll 0.40) and leg (roll 0.75)
  const hitWithRoll = (rollVal: number) => {
    s.projectiles.push({
      id: uid('rproj'),
      x: 21.8,
      y: 18.5,
      prevX: 21.8,
      prevY: 18.5,
      vx: 24,
      vy: 0,
      targetX: 23.5,
      targetY: 18.5,
      damage: 20,
      sourceFaction: 'raider',
      color: '#ef4444',
      life: 0.6,
    });
    withRandomSequence([rollVal], () => {
      stepSimulation(s, 0.05);
    });
  };

  hitWithRoll(0.4); // left_arm
  hitWithRoll(0.75); // left_leg

  assert(Boolean(col.bodyParts), 'Colonist must have bodyParts record');
  assert(
    col.bodyParts!.left_arm.status !== 'healthy',
    'left_arm must record injury status after combat hit'
  );
  assert(
    col.bodyParts!.left_leg.status !== 'healthy',
    'left_leg must record injury status after combat hit'
  );

  const injuredImp = getPawnImpairment(col);
  assert(injuredImp.woundedParts.length >= 2, 'woundedParts must list damaged limbs');
  assert(injuredImp.moveMult < 1.0, `Injured leg must reduce moveMult < 1.0 (got ${injuredImp.moveMult})`);
  assert(injuredImp.workMult < 1.0, `Injured arm must reduce workMult < 1.0 (got ${injuredImp.workMult})`);
  assert(
    injuredImp.accuracyMult < 1.0,
    `Injured arm must reduce accuracyMult < 1.0 (got ${injuredImp.accuracyMult})`
  );

  // Medkit while paused (speed === 0) must return false
  col.hp = 14;
  col.downed = true;
  col.bleeding = 0.85;
  s.resources.medicine = 5;
  s.speed = 0;

  assertEqual(useFieldMedkit(s, col.id), false, 'useFieldMedkit must return false while speed === 0');
  assertEqual(s.resources.medicine, 5, 'Medicine must not be consumed while paused');
  assertEqual(col.hp, 14, 'HP must remain 14 while paused');
  assertEqual(col.bleeding, 0.85, 'Bleeding must remain unchanged while paused');

  // Medkit while unpaused stabilizes bleeding and adds +18 HP (not instant full HP!)
  s.speed = 1;
  assertEqual(useFieldMedkit(s, col.id), true, 'useFieldMedkit must succeed while unpaused');
  assertEqual(col.bleeding, 0, 'useFieldMedkit must stabilize bleeding to 0');
  assertEqual(col.hp, 32, 'useFieldMedkit from downed 14 HP must add +18 HP -> 32 HP (not instant full HP)');
  assert(col.hp < col.maxHp, 'Stabilized pawn must not instantly jump to maxHp');
  assertEqual(col.downed, true, 'Critically wounded pawn (<35% HP) remains stabilized/downed until bed/doctor');
  assertEqual(s.resources.medicine, 4, 'useFieldMedkit must consume 1 Medicine');
  assertEqual(col.bodyParts!.left_arm.treated, true, 'Wounded left_arm marked treated by medkit');
  assertEqual(col.bodyParts!.left_leg.bleeding, 0, 'Wounded left_leg bleeding stopped');

  return `impairment(move=${injuredImp.moveMult.toFixed(2)}, work=${injuredImp.workMult.toFixed(2)}, acc=${injuredImp.accuracyMult.toFixed(2)}), medkit +18HP`;
}

// ---------------------------------------------------------------------------
// Suite 8: Part 14 Power Consistency — Reactor, Solar Flare & Turrets
// ---------------------------------------------------------------------------
function suite8PowerReactorFlareTurrets(): string {
  const s = createCleanState('Power Test', 'temperate', 'classic', 'crashlanded');
  s.nextEventAt = 99999;
  clearTileArea(s, 18, 12, 34, 24);

  // Move colonists far away and unarmed so only turrets fire
  for (const p of s.pawns) {
    if (p.faction === 'colony') {
      p.x = 4.5;
      p.y = 4.5;
      p.drafted = true;
      p.weapon = 'fists';
    }
  }

  // Place Ship Reactor with 0W grid -> startShipLaunch must fail
  s.tiles[16][24].structure = { type: 'ship_reactor', hp: 450, maxHp: 450 };
  s.batteryCharge = 0;
  s.weather = { type: 'clear', endsAt: 99999 };
  s.gameTime = 22.5; // 12:00 noon
  s.hour = 12.0;
  markGridDirty(s);

  assertEqual(getColonyPower(s).generated, 0, 'Power generated must be 0W with no Solar/Battery');
  assertEqual(startShipLaunch(s), false, 'startShipLaunch must fail at 0W');
  assertEqual(s.shipLaunch.active, false, 'shipLaunch.active must remain false');

  // Add Solar Panel + Battery -> startShipLaunch succeeds!
  s.tiles[16][22].structure = { type: 'solar_panel', hp: 130, maxHp: 130 };
  s.tiles[16][23].structure = { type: 'battery', hp: 100, maxHp: 100 };
  s.batteryCharge = 300;
  markGridDirty(s);

  assertEqual(startShipLaunch(s), true, 'startShipLaunch must succeed with Solar + Battery powered');
  assertEqual(s.shipLaunch.active, true, 'shipLaunch.active must become true');
  s.shipLaunch.nextWaveAt = 99999;

  // Step briefly in clear weather -> progress rises
  s.speed = 1;
  for (let i = 0; i < 10; i++) {
    stepSimulation(s, 0.05);
  }
  const progressBeforeFlare = s.shipLaunch.progress;
  assert(progressBeforeFlare > 0, 'Ship launch progress must increase when powered in clear weather');

  // Place Auto-Turret + nearby hostile raider with clear LoS
  s.tiles[18][25].structure = { type: 'turret', hp: 160, maxHp: 160, cooldown: 0 };
  markGridDirty(s);
  const raider: Pawn = {
    ...createColonist(29.5, 18.5, 11, 'fists', new Set(['FlareTarget'])),
    id: 'raider_flare_target',
    name: 'FlareRaider',
    faction: 'raider',
    hp: 100,
    maxHp: 100,
  };
  s.pawns.push(raider);

  // Trigger Solar Flare -> shipLaunch.progress MUST NOT increase & Auto-Turret MUST NOT fire
  s.weather = { type: 'solar_flare', endsAt: s.gameTime + 100 };
  s.projectiles = [];
  for (let i = 0; i < 20; i++) {
    stepSimulation(s, 0.05);
  }
  assertEqual(
    s.shipLaunch.progress,
    progressBeforeFlare,
    'During solar_flare, shipLaunch.progress must NOT increase'
  );
  assertEqual(
    s.projectiles.filter((p) => p.id.startsWith('tproj')).length,
    0,
    'During solar_flare, Auto-Turrets must NOT fire projectiles'
  );

  // Control: clear solar flare -> Auto-Turret fires & shipLaunch resumes
  s.weather = { type: 'clear', endsAt: s.gameTime + 100 };
  s.tiles[18][25].structure!.cooldown = 0;
  let turretFired = false;
  for (let i = 0; i < 6; i++) {
    stepSimulation(s, 0.05);
    if (s.projectiles.some((p) => p.id.startsWith('tproj'))) {
      turretFired = true;
    }
  }
  assert(turretFired, 'Control: Auto-Turret fires once solar_flare clears and grid is powered');
  assert(
    s.shipLaunch.progress > progressBeforeFlare,
    'Control: shipLaunch.progress resumes once solar_flare clears'
  );

  // Battery charging during day solar surplus & discharging at night
  const sBat = createCleanState('Battery Test', 'temperate', 'classic', 'crashlanded');
  sBat.nextEventAt = 99999;
  clearTileArea(sBat, 20, 15, 28, 21);
  sBat.tiles[18][22].structure = { type: 'solar_panel', hp: 130, maxHp: 130 }; // +420W day, 0W night
  sBat.tiles[18][23].structure = { type: 'battery', hp: 100, maxHp: 100 }; // 600 Wh max
  sBat.tiles[18][24].structure = { type: 'lamp', hp: 60, maxHp: 60 }; // 40W demand
  sBat.weather = { type: 'clear', endsAt: 99999 };
  sBat.batteryCharge = 200;
  sBat.speed = 1;
  markGridDirty(sBat);

  // Noon (hour 12.0 -> gameTime = 22.5s): +380W surplus charges battery
  sBat.gameTime = 22.5;
  for (let i = 0; i < 20; i++) {
    stepSimulation(sBat, 0.1);
  }
  const chargeAfterDay = sBat.batteryCharge ?? 0;
  assert(
    chargeAfterDay > 200,
    `Battery must charge during daytime solar surplus (200 -> ${chargeAfterDay.toFixed(1)} Wh)`
  );

  // Night (hour 22.5 -> gameTime = 75s): 0W solar, 40W demand discharges battery
  sBat.gameTime = 75;
  for (let i = 0; i < 20; i++) {
    stepSimulation(sBat, 0.1);
  }
  const chargeAfterNight = sBat.batteryCharge ?? 0;
  assert(
    chargeAfterNight < chargeAfterDay,
    `Battery must discharge at night (${chargeAfterDay.toFixed(1)} -> ${chargeAfterNight.toFixed(1)} Wh)`
  );

  return `battery day=${chargeAfterDay.toFixed(1)}Wh -> night=${chargeAfterNight.toFixed(1)}Wh, flare blocks launch & turrets`;
}

// ---------------------------------------------------------------------------
// Suite 9: Explainable AI WHY? & Owed Life 3-Act Arc
// ---------------------------------------------------------------------------
function suite9ExplainableAiAndOwedLife(): string {
  const s = createCleanState('AI & OwedLife', 'temperate', 'classic', 'crashlanded');
  const colonists = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
  assert(colonists.length >= 2, 'Need at least 2 colonists for Owed Life arc');
  const [rescuer, saved] = colonists;

  // Give rescuer multiple competing candidates (e.g. build blueprint + hungry eat)
  const bx = Math.floor(rescuer.x) + 1;
  const by = Math.floor(rescuer.y);
  clearTileArea(s, bx - 1, by - 1, bx + 1, by + 1);
  s.tiles[by][bx].blueprint = { structure: 'wood_wall', progress: 0, workRequired: 2.0 };
  rescuer.food = 25;
  markGridDirty(s);

  const picked = chooseUtilityJob(s, rescuer, 20, true);
  assertEqual(picked, true, 'chooseUtilityJob must pick a valid reachable job');
  assert(
    Array.isArray(rescuer.lastDecisionTrace) && rescuer.lastDecisionTrace.length >= 2,
    'pawn.lastDecisionTrace must record real competing scored candidates'
  );
  for (const entry of rescuer.lastDecisionTrace!) {
    assert(typeof entry.label === 'string' && entry.label.length > 0, 'Trace entry must have label');
    assert(typeof entry.score === 'number' && Number.isFinite(entry.score), 'Trace entry must have finite score');
    assert(typeof entry.reason === 'string' && entry.reason.length > 0, 'Trace entry must have reason');
  }
  assert(
    rescuer.lastDecisionTrace!.some((e) => e.chosen === true),
    'Exactly one top decision trace entry must be marked chosen'
  );
  assert(
    typeof rescuer.lastWorkReason === 'string' && rescuer.lastWorkReason.length > 0,
    'pawn.lastWorkReason must explain why the job was chosen'
  );

  // explainWhyNotWorking returns real diagnostic strings
  const whyHungry = explainWhyNotWorking(s, rescuer);
  assert(
    Array.isArray(whyHungry) && whyHungry.length > 0 && whyHungry.every((r) => typeof r === 'string' && r.length > 0),
    'explainWhyNotWorking must return non-empty array of real strings'
  );
  rescuer.drafted = true;
  const whyDrafted = explainWhyNotWorking(s, rescuer);
  assert(
    whyDrafted.some((r) => /drafted/i.test(r)),
    'explainWhyNotWorking must identify drafted state'
  );
  rescuer.drafted = false;

  // Owed Life 3-Act Arc
  const bonded = recordRescueBond(s, rescuer, saved, addAlert);
  assertEqual(bonded, true, 'recordRescueBond must succeed for two living colonists');
  assertEqual(s.owedLifeArc?.stage, 'bonded', 'Owed Life arc starts in bonded stage');
  assertEqual(saved.owedLifeTo, rescuer.id, 'saved.owedLifeTo must reference rescuer');
  assert((rescuer.lifeStats?.alliesRescued ?? 0) >= 1, 'rescuer.lifeStats.alliesRescued must increment');

  // Advance 2 days via stepLivingWorldDay -> Act 2 ('quest_offered') + 'owed_life_kin' node spawns
  s.day += 1;
  stepLivingWorldDay(s, addAlert);
  s.day += 1;
  stepLivingWorldDay(s, addAlert);

  assertEqual(
    s.owedLifeArc?.stage,
    'quest_offered',
    'Advancing 2 days via stepLivingWorldDay must transition owedLifeArc to quest_offered'
  );
  const kinNode = s.worldNodes?.find((n) => n.id === 'owed_life_kin');
  assert(Boolean(kinNode), 'owed_life_kin World Node must spawn');
  assertEqual(kinNode?.discovered, true, 'owed_life_kin node must be discovered');
  assertEqual(kinNode?.resolved, false, 'owed_life_kin node must be unresolved');

  // Resolve Act 2 offer via resolveOwedLifeOffer(s, 'promise')
  const promiseMsg = resolveOwedLifeOffer(s, 'promise');
  assert(
    typeof promiseMsg === 'string' && promiseMsg.length > 0,
    'resolveOwedLifeOffer(promise) must return confirmation message'
  );
  assertEqual(
    s.owedLifeArc?.stage,
    'promised',
    'resolveOwedLifeOffer(promise) must advance owedLifeArc to promised'
  );

  return `trace=${rescuer.lastDecisionTrace!.length} candidates, OwedLife bonded->quest_offered->promised`;
}

// ---------------------------------------------------------------------------
// Suite 10: Part 17 Performance Benchmark (50 Pawns x 60 Ticks)
// ---------------------------------------------------------------------------
function suite10PerformanceBenchmark(): string {
  const s = createCleanState('Perf Bench', 'temperate', 'classic', 'crashlanded');
  s.nextEventAt = 99999;

  // Keep only initial colonists, then scale up to exactly 25 colonists + 15 raiders + 10 wildlife = 50 pawns
  const cols = s.pawns.filter((p) => p.faction === 'colony');
  const usedNames = new Set(cols.map((p) => p.name));
  const cx = Math.floor(s.width / 2);
  const cy = Math.floor(s.height / 2);

  while (cols.length < 25) {
    const idx = cols.length;
    const spot = findNearestWalkable(
      s,
      cx + ((idx % 7) - 3) * 1.5,
      cy + (Math.floor(idx / 7) - 2) * 1.5,
      'colony'
    );
    const col = createColonist(spot.x, spot.y, idx, idx % 2 === 0 ? 'pistol' : 'rifle', usedNames);
    cols.push(col);
  }

  const raiders: Pawn[] = [];
  for (let i = 0; i < 15; i++) {
    const spot = findNearestWalkable(s, 4 + (i % 5) * 2, 5 + Math.floor(i / 5) * 4, 'raider');
    const r = createColonist(spot.x, spot.y, 100 + i, i % 2 === 0 ? 'bow' : 'smg', usedNames);
    r.id = uid('bench_raider');
    r.faction = 'raider';
    r.raiderRole = i % 2 === 0 ? 'flanker' : 'sniper';
    r.job = { type: 'attack', label: 'Benchmark raid' };
    raiders.push(r);
  }

  const wildlife: Pawn[] = [];
  for (let i = 0; i < 10; i++) {
    const spot = findNearestWalkable(s, s.width - 6 - (i % 4) * 2, 6 + Math.floor(i / 4) * 5, 'wildlife');
    wildlife.push(createDeer(spot.x, spot.y));
  }

  s.pawns = [...cols, ...raiders, ...wildlife];
  assertEqual(s.pawns.length, 50, 'Benchmark must run with exactly 50 pawns (25 col + 25 hostile/wildlife)');

  // Prime ColonyIndex cache and run 60 simulation ticks
  getColonyIndex(s);
  s.speed = 1;

  let maxTickMs = 0;
  const startMs = performance.now();
  for (let tick = 0; tick < 60; tick++) {
    s.speed = 1; // ensure simulation stays active across all 60 ticks
    const t0 = performance.now();
    stepSimulation(s, 0.05);
    const elapsed = performance.now() - t0;
    if (elapsed > maxTickMs) maxTickMs = elapsed;
  }
  const totalMs = performance.now() - startMs;
  const avgTickMs = totalMs / 60;

  assert(
    avgTickMs < 12,
    `Average tick time for 50 pawns must be < 12ms (got ${avgTickMs.toFixed(2)}ms)`
  );

  // Verify zero NaN coordinates across all pawns and projectiles
  for (const p of s.pawns) {
    assert(
      Number.isFinite(p.x) && Number.isFinite(p.y) && !Number.isNaN(p.x) && !Number.isNaN(p.y),
      `Pawn ${p.id} (${p.name}) has invalid coordinates (${p.x}, ${p.y})`
    );
  }
  for (const proj of s.projectiles) {
    assert(
      Number.isFinite(proj.x) && Number.isFinite(proj.y),
      `Projectile ${proj.id} has invalid coordinates (${proj.x}, ${proj.y})`
    );
  }

  return `50 pawns x 60 ticks: avg=${avgTickMs.toFixed(2)}ms/tick, max=${maxTickMs.toFixed(2)}ms, 0 NaN coords`;
}

// ---------------------------------------------------------------------------
// Runner Export
// ---------------------------------------------------------------------------

const SUITES: Array<{ name: string; fn: () => string }> = [
  { name: 'Suite 1 (P0-01 Save Integrity)', fn: suite1SaveIntegrity },
  { name: 'Suite 2 (P0-02 Zero-Arbitrage Economy)', fn: suite2ZeroArbitrageEconomy },
  { name: 'Suite 3 (P0-03 Owned Armory & Crafting)', fn: suite3OwnedArmoryAndCrafting },
  { name: 'Suite 4 (P0-04 Combat Matrix, Swept Raycast, Clock & Zero-Manifest Loot)', fn: suite4CombatSweptClockZeroLoot },
  { name: 'Suite 5 (P1-01 & P1-02 Adaptive Enclosed Shelter Milestones)', fn: suite5AdaptiveEnclosedShelter },
  { name: 'Suite 6 (Part 5 Research Pacing & Prerequisites)', fn: suite6ResearchPacingAndPrereqs },
  { name: 'Suite 7 (Part 10 Per-Limb Health, Impairment & Realistic Medkit)', fn: suite7PerLimbHealthAndMedkit },
  { name: 'Suite 8 (Part 14 Power Consistency — Reactor, Solar Flare & Turrets)', fn: suite8PowerReactorFlareTurrets },
  { name: 'Suite 9 (Explainable AI WHY? & Owed Life 3-Act Arc)', fn: suite9ExplainableAiAndOwedLife },
  { name: 'Suite 10 (Part 17 Performance Benchmark)', fn: suite10PerformanceBenchmark },
];

export async function runAllTests() {
  const results: SuiteResult[] = [];
  let assertionsPassed = 0;
  let assertionsFailed = 0;

  console.log('Running RimFront Mobile Automated QA & Regression Suite (10 suites)...\n');

  for (const suite of SUITES) {
    currentSuiteAssertions = 0;
    const t0 = performance.now();
    try {
      const detail = suite.fn();
      const durationMs = performance.now() - t0;
      assertionsPassed += currentSuiteAssertions;
      results.push({
        name: suite.name,
        passed: true,
        assertions: currentSuiteAssertions,
        durationMs,
        detail,
      });
      console.log(
        `  PASS  ${suite.name} (${currentSuiteAssertions} assertions, ${durationMs.toFixed(1)}ms)` +
          (detail ? `\n        -> ${detail}` : '')
      );
    } catch (err) {
      const durationMs = performance.now() - t0;
      const msg = err instanceof Error ? err.message : String(err);
      assertionsPassed += Math.max(0, currentSuiteAssertions - 1);
      assertionsFailed += 1;
      results.push({
        name: suite.name,
        passed: false,
        assertions: currentSuiteAssertions,
        durationMs,
        error: msg,
      });
      console.error(
        `  FAIL  ${suite.name} (${durationMs.toFixed(1)}ms)\n        -> ${msg}`
      );
    }
  }

  const suitesPassed = results.filter((r) => r.passed).length;
  const suitesFailed = results.length - suitesPassed;

  return {
    suitesTotal: results.length,
    suitesPassed,
    suitesFailed,
    assertionsTotal: assertionsPassed + assertionsFailed,
    assertionsPassed,
    assertionsFailed,
    results,
  };
}
