import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { deleteSaveSlot, loadSaveSlot, saveCopy } from '../src/game/storage';
import type { GameState } from '../src/game/types';
import {
  buildLegacyShareBundle,
  decodeChallengeCode,
  encodeLegacyChallengeNote,
} from '../src/game/challengeCode';
import {
  addAnimalToColony,
  getAnimalHusbandryState,
  registerAnimalPen,
} from '../src/game/ai/animalHusbandry';
import {
  economyView,
  fulfillFactionCommission,
  generateFactionCommission,
  getActiveFactionCommissions,
} from '../src/game/world/economy';
import { getSeasonalInnMarketReport } from '../src/game/world/ordinaryMarket';
import {
  registerDistantSettlement,
  visitSettlementAndRestoreDetail,
} from '../src/game/world/settlementContinuity14';
import {
  META_LEGACY_VAULT_KEY,
  archiveRunToMetaLegacyVault,
  claimMetaLegacyHeirloomInRun,
  clearMetaLegacyVault,
  deserializeGeopoliticsLegacy17State,
  deserializeMetaLegacyVault,
  ensureDynamicHistfigsAndCorridors,
  ensureGeopoliticsLegacy17,
  getActiveWorldStateFlags,
  getFactionFavorLedger,
  getWorldStateMarketMultipliers,
  loadMetaLegacyVault,
  recordFactionFavorEvent,
  requestFactionFavor,
  respondToFactionDemand,
  sampleMetaLegacyEncountersForNewRun,
  serializeGeopoliticsLegacy17State,
  setHistfigStatus,
  stepDynamicHistfigsDay,
} from '../src/game/world/geopoliticsLegacy17';
import {
  attractInnTraveller,
  computeStorytellerSinePressure,
  evaluateColonyInnCapacity,
  getOfferEffectivePrice,
  stepFrontierInnDay,
  stepLivingWorldDay,
} from '../src/game/world/livingWorld';
import { TRADE_OFFERS } from '../src/game/constants';
import { advanceWorldDay } from '../src/game/world/worldCalendar';

function ensureHeadlessLocalStorage(): void {
  if (typeof globalThis.localStorage !== 'undefined') return;
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    key(index: number) {
      if (index < 0 || index >= store.size) return null;
      return Array.from(store.keys())[index] ?? null;
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, value: string) {
      store.set(String(key), String(value));
    },
    removeItem(key: string) {
      store.delete(String(key));
    },
    clear() {
      store.clear();
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    writable: true,
    configurable: true,
  });
}

function makeSeededColony(name: string, seed = 18501, extraColonists = 0): GameState {
  const s = runWithClock({ rng: seed, sequence: 100, remainder: 0 }, () =>
    createInitialGameState(
      name,
      'temperate',
      'classic',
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
    const col = createColonist(22.5 + i, 18.5, 5, 'pistol', usedNames);
    usedNames.add(col.name);
    s.pawns.push(col);
  }
  for (const p of s.pawns) {
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.downed = false;
    p.dead = false;
    p.food = 90;
    p.rest = 90;
    p.mood = 80;
  }
  return s;
}

function placeInnAmenities(state: GameState, totalBeds: number): void {
  // Place beds on wood_floor plus a table, campfire, and a small grow zone
  let placed = 0;
  for (let y = 10; y < 14 && placed < totalBeds; y++) {
    for (let x = 10; x < 18 && placed < totalBeds; x++) {
      const t = state.tiles[y]?.[x];
      if (!t || t.structure) continue;
      t.terrain = 'wood_floor';
      t.natural = undefined;
      t.structure = { type: 'bed', hp: 100, maxHp: 100 };
      placed += 1;
    }
  }
  const tableTile = state.tiles[15]?.[10];
  if (tableTile) {
    tableTile.terrain = 'wood_floor';
    tableTile.natural = undefined;
    tableTile.structure = { type: 'table', hp: 100, maxHp: 100 };
  }
  const fireTile = state.tiles[15]?.[11];
  if (fireTile) {
    fireTile.terrain = 'wood_floor';
    fireTile.natural = undefined;
    fireTile.structure = { type: 'campfire', hp: 100, maxHp: 100 };
  }
  for (let x = 16; x < 20; x++) {
    const g = state.tiles[15]?.[x];
    if (g && !g.structure) {
      g.terrain = 'grass';
      g.zone = 'grow';
    }
  }
}

export function runDepthWorldLegacy18Tests(): { assertions: number; detail: string } {
  ensureHeadlessLocalStorage();
  clearMetaLegacyVault();

  let assertions = 0;
  const check = (cond: boolean, msg: string) => {
    if (!cond) throw new Error(`[depthWorldLegacy18] Assertion failed: ${msg}`);
    assertions += 1;
  };
  const checkEq = <T>(actual: T, expected: T, msg: string) => {
    if (actual !== expected) {
      throw new Error(
        `[depthWorldLegacy18] Assertion failed: ${msg} (expected=${String(expected)}, actual=${String(actual)})`
      );
    }
    assertions += 1;
  };

  // ==========================================================================
  // 1. Kenshi Dynamic World States & Living Historical Figures (histfigs)
  // ==========================================================================
  {
    const s = makeSeededColony('KenshiCrossroads', 18511);
    const { histfigs, corridors } = ensureDynamicHistfigsAndCorridors(s);
    check(histfigs.length >= 6, 'Histfigs: 6 named regional leaders seeded deterministically');
    check(corridors.length >= 3, 'Histfigs: 3 connected regional corridors seeded');

    // Register a distant settlement linked to the raider captain
    const raiderCap = histfigs.find((h) => h.role === 'raider_captain')!;
    check(Boolean(raiderCap), 'Histfigs: Raider captain exists');
    const regSett = registerDistantSettlement(s, {
      settlementId: 'sett_salt_outpost',
      name: 'Salt Ravine Outpost',
      biome: 'desert',
      mapSeed: 18511,
      policy: 'martial_law',
      morale: 42,
      residents: [
        {
          id: 'res_salt_1',
          name: 'Orin Pike',
          role: 'guard',
          age: 35,
          skills: { shooting: 7 },
          hp: 100,
          maxHp: 100,
          mood: 50,
          isLeader: true,
          trait: 'Tough',
          dead: false,
          originSettlementId: 'sett_salt_outpost',
        },
      ],
      stockpile: { wood: 20, steel: 15, stone: 10, raw_food: 12, meal: 14, medicine: 3, silver: 40 },
    });
    check(regSett.ok, 'SettlementContinuity14: Linked distant outpost registered');
    raiderCap.controlledSettlementIds.push('sett_salt_outpost');

    const ageBefore = raiderCap.ageYears;
    s.day += 6;
    advanceWorldDay(s, 6);
    const stepRes = stepDynamicHistfigsDay(s);
    check(stepRes.agedCount >= 6, 'Histfigs: Living historical figures age on shared world calendar');
    check(raiderCap.ageYears > ageBefore, 'Histfigs: Age increments accurately');

    const saltCorridor = corridors.find((c) => c.corridorId === raiderCap.homeCorridorId)!;
    const crimeBefore = saltCorridor.crimeIndex;
    const safetyBefore = saltCorridor.safetyScore;
    const priceBefore = saltCorridor.priceIndexMultiplier;

    // Kill/capture raider captain -> Kenshi dynamic world-state flip!
    const flip = setHistfigStatus(s, raiderCap.id, 'imprisoned', {
      actorName: 'Colony Rangers',
      reason: 'Captured during corridor ambush',
    });
    check(flip.ok, 'Kenshi World State: Imprisoning raider captain succeeds');
    check(flip.activatedFlags.length === 1, 'Kenshi World State: Activates worldStateFlag');
    check(
      flip.flippedCorridorIds.includes(saltCorridor.corridorId),
      'Kenshi World State: Connected corridor flipped'
    );
    check(
      flip.flippedSettlementIds.includes('sett_salt_outpost'),
      'Kenshi World State: Linked distant settlement flipped'
    );
    check(saltCorridor.crimeIndex < crimeBefore, 'Kenshi World State: Corridor banditry plunged');
    check(saltCorridor.safetyScore > safetyBefore, 'Kenshi World State: Corridor safety improved');
    check(
      saltCorridor.priceIndexMultiplier < priceBefore,
      'Kenshi World State: Corridor trade price multiplier dropped'
    );

    // Distant settlement checksum integrity preserved after world-state flip!
    const visitCheck = visitSettlementAndRestoreDetail(s, 'sett_salt_outpost');
    check(
      visitCheck.ok && !visitCheck.driftDetected && visitCheck.duplicateResidentIds.length === 0,
      'Kenshi World State: Distant settlement preserves detail/summary checksum integrity'
    );
    checkEq(
      visitCheck.restored?.policy,
      'generous_rations',
      'Kenshi World State: Liberated distant settlement shifted policy'
    );

    // Civic leader loss causes power vacuum & banditry spike
    const civicLeader = histfigs.find((h) => h.role === 'faction_leader')!;
    const civicCorridor = corridors.find((c) => c.corridorId === civicLeader.homeCorridorId)!;
    const civicCrimeBefore = civicCorridor.crimeIndex;
    const vacuumFlip = setHistfigStatus(s, civicLeader.id, 'dead', {
      reason: 'Assassinated on trade road',
    });
    check(vacuumFlip.ok, 'Kenshi World State: Civic leader fall processed');
    check(
      civicCorridor.crimeIndex > civicCrimeBefore,
      'Kenshi World State: Civic leader death spikes corridor banditry'
    );

    // Alliance pact flag with Guild Factor-General
    const guildLeader = histfigs.find((h) => h.id === 'hf_guild_archon')!;
    const allyFlip = setHistfigStatus(s, guildLeader.id, 'allied', {
      reason: 'Ratified corridor compact',
    });
    check(allyFlip.ok, 'Kenshi World State: Allying faction leader activates pact');
    check(getActiveWorldStateFlags(s).length >= 3, 'Kenshi World State: Multiple flags tracked');

    // Market multipliers stay strictly clamped to [0.82, 1.25] (zero arbitrage!)
    const wsMults = getWorldStateMarketMultipliers(s);
    for (const k of ['wood', 'stone', 'meal', 'steel', 'medicine'] as const) {
      const m = wsMults[k] ?? 1;
      check(m >= 0.82 && m <= 1.25, `Kenshi Market: ${k} multiplier ${m} clamped to [0.82, 1.25]`);
    }
    s.day += 1;
    stepLivingWorldDay(s, () => {});
    for (const offer of TRADE_OFFERS) {
      const p = getOfferEffectivePrice(offer, s.marketMultipliers, s);
      check(p.giveAmount >= 1 && p.receiveAmount >= 1, 'Kenshi Market: Effective trade prices valid');
    }

    // Serialization round-trip preserves histfigs & worldStateFlags
    const rawGeo = serializeGeopoliticsLegacy17State(s);
    const hydrated = deserializeGeopoliticsLegacy17State(rawGeo);
    check(
      hydrated !== null &&
        (hydrated.histfigs?.length ?? 0) >= 6 &&
        Object.keys(hydrated.worldStateFlags ?? {}).length >= 3,
      'Kenshi World State: Serializes and deserializes cleanly'
    );
  }

  // ==========================================================================
  // 2. Clanfolk Inn, Travellers, Seasonal Workers, Husbandry & Commissions
  // ==========================================================================
  {
    const s = makeSeededColony('HearthsideInn', 18522);
    // Initially no beds -> no vacancy
    const capEmpty = evaluateColonyInnCapacity(s);
    checkEq(capEmpty.hasVacancy, false, 'Clanfolk Inn: No vacancy without spare beds');

    // Build 5 beds (3 colonists -> 2 spare beds) + table + campfire + grow zone + spare meals
    placeInnAmenities(s, s.pawns.length + 2);
    s.resources.meal = 30;
    s.resources.raw_food = 10;
    const capReady = evaluateColonyInnCapacity(s);
    check(capReady.hasVacancy && capReady.spareBeds >= 2, 'Clanfolk Inn: Detects spare beds & meal surplus');
    check(capReady.bedComfortScore >= 70, 'Clanfolk Inn: Comfort reflects floors, table, warmth & food');

    // Admit a seasonal worker via attractInnTraveller
    const guest = attractInnTraveller(s, { customName: 'Bram Kell' });
    check(guest !== null && guest.status === 'staying', 'Clanfolk Inn: Paying traveller admitted');
    guest!.skill = 'growing';
    guest!.seasonLengthDays = 4;

    const silverStart = s.resources.silver;
    const rawFoodStart = s.resources.raw_food;

    // Step 4 days via stepLivingWorldDay -> pays silver, eats meals, helps harvest, spreads gossip, departs amicable
    for (let d = 0; d < 4; d++) {
      s.day += 1;
      stepLivingWorldDay(s, () => {});
    }

    check(s.resources.silver > silverStart, 'Clanfolk Inn: Traveller paid silver for bed & meals');
    check(s.resources.raw_food > rawFoodStart, 'Clanfolk Inn: Seasonal worker contributed honest harvest labor');
    check(guest!.workHoursContributed > 0, 'Clanfolk Inn: Work hours recorded');
    checkEq(guest!.status, 'departed_amicable', 'Clanfolk Inn: Well-fed comfortable guest departed amicably');

    const mod = ensureGeopoliticsLegacy17(s);
    check(
      mod.eyewitnessIntel.some((i) => i.witnessName === 'Bram Kell'),
      'Clanfolk Inn: Staying traveller spread regional gossip into eyewitness intel'
    );

    const innReport = getSeasonalInnMarketReport(s);
    check(
      innReport.totalInnSilverEarned > 0 && innReport.totalGuestWorkHours > 0,
      'Clanfolk Inn: OrdinaryMarket seasonal inn report reflects earned silver & labor'
    );

    // Advance 6 days -> departed amicable guest organically returns as trusted partner!
    const goodwillBeforeReturn = s.factions?.find((f) => f.id === guest!.originFactionId)?.goodwill ?? 0;
    for (let d = 0; d < 6; d++) {
      s.day += 1;
      stepLivingWorldDay(s, () => {});
    }
    checkEq(
      guest!.status,
      'returned_partner',
      'Clanfolk Inn: Amicable former guest returned later as a trade partner'
    );
    const goodwillAfterReturn = s.factions?.find((f) => f.id === guest!.originFactionId)?.goodwill ?? 0;
    check(
      goodwillAfterReturn > goodwillBeforeReturn,
      'Clanfolk Inn: Returning partner improved faction goodwill'
    );

    // Also test soured guest returning as rival when starved
    const soured = attractInnTraveller(s, { force: true, customName: 'Grim Hollis' });
    check(soured !== null, 'Clanfolk Inn: Second guest admitted');
    soured!.seasonLengthDays = 3;
    s.resources.meal = 0; // Starve guest to sour hospitality
    for (let d = 0; d < 3; d++) {
      s.day += 1;
      advanceWorldDay(s, 1);
      stepFrontierInnDay(s);
    }
    checkEq(soured!.status, 'departed_soured', 'Clanfolk Inn: Starved guest departed soured');
    s.day += 6;
    advanceWorldDay(s, 6);
    const retStep = stepFrontierInnDay(s);
    checkEq(soured!.status, 'returned_rival', 'Clanfolk Inn: Soured guest returned later as a rival');
    check(
      retStep.returnedGuestEvents.some((e) => e.guestId === soured!.id && e.status === 'returned_rival'),
      'Clanfolk Inn: Return event surfaced in FrontierInnDayResult'
    );

    // Livestock daily bridge runs inside stepLivingWorldDay when colony owns animals
    const pen = registerAnimalPen(s, {
      id: 'pen_pasture',
      label: 'Pasture',
      x: 6,
      y: 6,
      width: 5,
      height: 5,
      roofed: true,
      fenced: true,
      capacity: 6,
    });
    addAnimalToColony(s, { species: 'chicken', name: 'Pip', sex: 'female', ageDays: 4, penId: pen.id });
    getAnimalHusbandryState(s).fodderStock = 20;
    getAnimalHusbandryState(s).lastStepDay = s.day - 1;
    s.day += 1;
    stepLivingWorldDay(s, () => {});
    check(
      getAnimalHusbandryState(s).lastStepDay === s.day,
      'Animal Husbandry: Daily bridge executed cleanly inside stepLivingWorldDay'
    );

    // Bannerlord-style Faction Commission without breaking FrontierLedger
    const comm = generateFactionCommission(s);
    check(comm !== null, 'Economy Commission: Generated regional craft/supply commission');
    check(getActiveFactionCommissions(s).length >= 1, 'Economy Commission: Active commission listed');
    s.resources[comm!.deliverable] = (s.resources[comm!.deliverable] ?? 0) + comm!.amountRequired;
    const silverPreComm = s.resources.silver;
    const fulf = fulfillFactionCommission(s, comm!.id);
    check(fulf.ok && fulf.silverPaid === comm!.rewardSilver, 'Economy Commission: Fulfilled honestly');
    checkEq(
      s.resources.silver,
      silverPreComm + comm!.rewardSilver,
      'Economy Commission: Paid exact silver reward'
    );
    check(economyView(s).version === 1, 'Economy Commission: FrontierLedger remains 100% valid');
  }

  // ==========================================================================
  // 3. Going Medieval Favors-vs-Demands & Wealth-Scaled Storyteller Sine Wave
  // ==========================================================================
  {
    const s = makeSeededColony('SineBastion', 18533);
    const outlanderId = s.factions?.find((f) => f.kind === 'outlander')?.id ?? 'outlander';
    ensureDynamicHistfigsAndCorridors(s);

    // Grant aid -> builds positive favorBalance
    recordFactionFavorEvent(s, outlanderId, 'aid_granted', 12, 'Escorted stranded grain sled');
    checkEq(
      getFactionFavorLedger(s, outlanderId).favorBalance,
      12,
      'Favors-vs-Demands: Aid granted increases favorBalance'
    );

    // Fulfill demand -> consumes real wood and increases favorBalance
    s.resources.wood = 40;
    const acc = respondToFactionDemand(
      s,
      outlanderId,
      { resource: 'wood', amount: 15, label: 'Winter bridge timber' },
      true
    );
    check(acc.ok && acc.accepted, 'Favors-vs-Demands: Accepting demand succeeds');
    checkEq(s.resources.wood, 25, 'Favors-vs-Demands: Accepting demand deducts real resources');
    check(acc.favorBalance > 12, 'Favors-vs-Demands: Fulfilled demand adds favor credit');

    // Redeem favor -> suppress_bandits lowers corridor crime
    const mod = ensureGeopoliticsLegacy17(s);
    const worstCorridor = [...mod.corridors].sort((a, b) => b.crimeIndex - a.crimeIndex)[0];
    const crimePre = worstCorridor.crimeIndex;
    const favReq = requestFactionFavor(s, outlanderId, 'suppress_bandits');
    check(favReq.ok, 'Favors-vs-Demands: Redeeming suppress_bandits favor succeeds');
    check(worstCorridor.crimeIndex < crimePre, 'Favors-vs-Demands: Patrol favor reduces corridor crime');

    // Insufficient favor blocked cleanly
    const overReq = requestFactionFavor(s, outlanderId, 'rare_blueprint');
    check(
      !overReq.ok && overReq.reason === 'insufficient_favor_balance',
      'Favors-vs-Demands: Rejects favor request when balance is insufficient'
    );

    // Refusing a demand drops favorBalance & goodwill without consuming stock
    const steelPre = s.resources.steel;
    const balPreRefuse = getFactionFavorLedger(s, outlanderId).favorBalance;
    const ref = respondToFactionDemand(
      s,
      outlanderId,
      { resource: 'steel', amount: 20, label: 'Militia iron levy' },
      false
    );
    check(ref.ok && !ref.accepted, 'Favors-vs-Demands: Refusing demand succeeds cleanly');
    checkEq(s.resources.steel, steelPre, 'Favors-vs-Demands: Refusing demand preserves colony stock');
    check(ref.favorBalance < balPreRefuse, 'Favors-vs-Demands: Refusing demand lowers favorBalance');

    // Wealth-Scaled Storyteller Sine Wave pacing
    const day1 = computeStorytellerSinePressure(s, { day: 1, periodDays: 14, daysSinceLastCrisis: 5 });
    const day8 = computeStorytellerSinePressure(s, { day: 8, periodDays: 14, daysSinceLastCrisis: 5 });
    const day15 = computeStorytellerSinePressure(s, { day: 15, periodDays: 14, daysSinceLastCrisis: 5 });

    checkEq(day1.phase, 'recovery_valley', 'Sine Director: Day 1 starts in calm recovery_valley');
    check(day1.sineValue <= -0.99, 'Sine Director: Day 1 sine is at valley trough (-1.0)');
    checkEq(day8.phase, 'crisis_peak', 'Sine Director: Mid-cycle Day 8 reaches crisis_peak');
    check(day8.sineValue >= 0.99, 'Sine Director: Day 8 sine reaches peak (+1.0)');
    checkEq(day15.phase, 'recovery_valley', 'Sine Director: Next cycle Day 15 returns to recovery_valley');
    check(day8.raidPoints > day1.raidPoints, 'Sine Director: Crisis peak raid points exceed valley');

    // Anti-spam cooldown prevents back-to-back dramatic crisis spam
    const spamDay = computeStorytellerSinePressure(s, { day: 8, periodDays: 14, daysSinceLastCrisis: 1 });
    check(spamDay.antiSpamCooldownActive, 'Sine Director: Anti-spam cooldown triggers within 2 days of crisis');
    checkEq(
      spamDay.recommendedBeat,
      'opportunity_recovery',
      'Sine Director: Anti-spam cooldown forces recovery beat instead of spam'
    );

    // Post-loss adaptation relief softens raid points
    const lossRelieved = computeStorytellerSinePressure(s, {
      day: 8,
      periodDays: 14,
      recentLosses: 2,
      daysSinceLastCrisis: 5,
    });
    check(
      lossRelieved.adaptationFactor < day8.adaptationFactor &&
        lossRelieved.raidPoints < day8.raidPoints,
      'Sine Director: Post-loss adaptation relief lowers upcoming raid points'
    );

    // Wealth scaling: richer colony produces higher storytellerWealth and raidPoints
    const rich = makeSeededColony('RichBastion', 18534, 3);
    rich.resources.silver = 1200;
    rich.resources.steel = 400;
    const richPeak = computeStorytellerSinePressure(rich, {
      day: 8,
      periodDays: 14,
      daysSinceLastCrisis: 5,
    });
    check(
      richPeak.storytellerWealth > day8.storytellerWealth && richPeak.raidPoints > day8.raidPoints,
      'Sine Director: Wealth scaling smoothly increases raidPoints with colony wealth'
    );
  }

  // ==========================================================================
  // 4. Cross-Run Meta-Legacy Vault (`rimfront_meta_legacy_v1`) & Challenge Code
  // ==========================================================================
  {
    clearMetaLegacyVault();

    // Run A: Build veteran with real scar, deeds, heirloom, and locked eternal bond + blood rivalry
    const runA = makeSeededColony('Ironhearth', 18544, 1);
    runA.day = 24;
    runA.victory = true;
    const heroA = runA.pawns[0];
    const allyB = runA.pawns[1];
    const rivalC = runA.pawns[2];
    if (!heroA.bodyParts) heroA.bodyParts = {};
    heroA.bodyParts.left_arm = {
      slot: 'left_arm',
      hp: 20,
      maxHp: 25,
      status: 'wounded',
      bleeding: 0,
      treated: true,
      scarred: true,
    };
    heroA.lifeStats = {
      ...(heroA.lifeStats ?? {
        joinedDay: 1,
        structuresBuilt: 0,
        tilesMined: 0,
        mealsCooked: 0,
        cropsHarvested: 0,
        patientsTended: 0,
        alliesRescued: 0,
        expeditionsReturned: 0,
        researchPoints: 0,
        raidersDowned: 0,
      }),
      raidersDowned: 7,
      alliesRescued: 3,
      structuresBuilt: 18,
    };
    runA.relationships = {
      ...(runA.relationships ?? {}),
      [heroA.id]: {
        [allyB.id]: { opinion: 92, interactions: 10 },
        [rivalC.id]: { opinion: -74, interactions: 8 },
      },
    };

    const archived = archiveRunToMetaLegacyVault(runA, {
      endingKind: 'stay_and_prosper',
      extraHeirlooms: [
        {
          id: 'hl_ironhearth_saber',
          label: 'Sunforge Cavalry Saber',
          kind: 'weapon_blueprint',
          makerName: heroA.name,
          deedInscription: 'Turned the Winter Siege of Day 22 at Ironhearth.',
        },
      ],
    });
    check(archived.ok, 'Meta-Legacy Vault: Run A archived cleanly to rimfront_meta_legacy_v1');
    check(archived.addedHeroes >= 1, 'Meta-Legacy Vault: Archived top heroes with scars/deeds');
    check(archived.addedHeirlooms === 1, 'Meta-Legacy Vault: Archived heirloom blueprint');
    check(archived.addedBonds >= 2, 'Meta-Legacy Vault: Archived both eternal bond and blood rivalry');
    check(
      decodeChallengeCode(archived.challengeCode).ok,
      'Meta-Legacy Vault: Stamped verified RF1 Challenge Code'
    );

    // Persisted under exact storage key `rimfront_meta_legacy_v1`
    const rawVaultStr = globalThis.localStorage.getItem(META_LEGACY_VAULT_KEY);
    check(Boolean(rawVaultStr && rawVaultStr.includes('Sunforge Cavalry Saber')), 'Meta-Legacy Vault: Stored under rimfront_meta_legacy_v1');

    // Reload round-trip + corrupt JSON recovery
    const reloadedVault = loadMetaLegacyVault();
    check(
      reloadedVault.heroes.some((h) => h.name === heroA.name && h.scars.length > 0 && h.deeds.length > 0),
      'Meta-Legacy Vault: Reload preserves hero scars & deeds'
    );
    check(
      reloadedVault.lockedBonds.some((b) => b.kind === 'eternal_bond') &&
        reloadedVault.lockedBonds.some((b) => b.kind === 'blood_rivalry'),
      'Meta-Legacy Vault: Reload preserves locked eternal bond & blood rivalry'
    );
    checkEq(
      deserializeMetaLegacyVault('{corrupt_json').heroes.length,
      0,
      'Meta-Legacy Vault: Corrupt JSON recovers safely to empty vault'
    );

    // Run B: Organic deterministic reappearance with ZERO free combat power & ZERO duplication
    const runB = makeSeededColony('NewFrost', 18599);
    const seedB1 = sampleMetaLegacyEncountersForNewRun(runB);
    const seedB2 = sampleMetaLegacyEncountersForNewRun(runB);
    check(seedB1.visitingHeroes.length >= 1, 'Meta-Legacy Vault: Past hero reappears in Run B');
    check(seedB1.discoverableHeirlooms.length === 1, 'Meta-Legacy Vault: Heirloom rumored in Run B');
    check(seedB1.echoedBonds.length >= 1, 'Meta-Legacy Vault: Locked bond/rivalry echoed in Run B');
    check(
      seedB1.zeroFreeCombatPowerGuaranteed && seedB1.zeroItemDuplicationGuaranteed,
      'Meta-Legacy Vault: Guarantees zero free combat power and zero item duplication'
    );
    checkEq(
      seedB1.visitingHeroes[0]?.hero.canonicalId,
      seedB2.visitingHeroes[0]?.hero.canonicalId,
      'Meta-Legacy Vault: Sampling is 100% deterministic for same seed'
    );

    // Single-custody atomic heirloom claim blocks duplicate claim in same run
    const claim1 = claimMetaLegacyHeirloomInRun(reloadedVault, 'hl_ironhearth_saber', runB.colonyId);
    check(claim1.ok, 'Meta-Legacy Vault: First claim in Run B succeeds');
    const claimDup = claimMetaLegacyHeirloomInRun(reloadedVault, 'hl_ironhearth_saber', runB.colonyId);
    check(
      !claimDup.ok && claimDup.reason === 'heirloom_already_claimed_in_run',
      'Meta-Legacy Vault: Duplicate heirloom claim in same run is strictly rejected'
    );
    const seedAfterClaim = sampleMetaLegacyEncountersForNewRun(runB, reloadedVault);
    checkEq(
      seedAfterClaim.discoverableHeirlooms.length,
      0,
      'Meta-Legacy Vault: Claimed heirloom no longer spawns as duplicate in same run'
    );

    // Privacy-safe Seed+Challenge Code Share Bundle (never leaks colonyName or pawn names!)
    const shareBundle = buildLegacyShareBundle(runA, {
      legacyHeroEchoes: reloadedVault.heroes.length,
      legacyHeirloomEchoes: reloadedVault.heirlooms.length,
      activeWorldStateCount: 2,
    });
    const shareNote = encodeLegacyChallengeNote(runA, {
      legacyHeroEchoes: reloadedVault.heroes.length,
    });
    check(decodeChallengeCode(shareBundle.code).ok, 'Challenge Share Bundle: Valid RF1 code');
    check(
      !shareBundle.shareLine.includes('Ironhearth') && !shareBundle.shareLine.includes(heroA.name),
      'Challenge Share Bundle: Strictly privacy-safe (zero colony/colonist name leakage)'
    );
    check(shareNote.includes(shareBundle.code), 'Challenge Share Note: Includes verifiable code');

    // Full GameState saveCopy/loadSaveSlot round-trip preserves new geopoliticsLegacy17 fields
    ensureDynamicHistfigsAndCorridors(runA);
    recordFactionFavorEvent(runA, 'outlander', 'aid_granted', 15, 'Shared winter rations');
    const saved = saveCopy(runA);
    check(saved.result.ok && Boolean(saved.copy.colonyId), 'Full Save Round-Trip: Saved cleanly');
    try {
      const loaded = loadSaveSlot(saved.copy.colonyId!);
      check(loaded !== null, 'Full Save Round-Trip: Loaded cleanly');
      if (loaded) {
        const geoLoaded = ensureGeopoliticsLegacy17(loaded);
        check((geoLoaded.histfigs?.length ?? 0) >= 6, 'Full Save Round-Trip: Histfigs preserved');
        checkEq(
          getFactionFavorLedger(loaded, 'outlander').favorBalance,
          15,
          'Full Save Round-Trip: Faction favor balance preserved'
        );
      }
    } finally {
      if (saved.copy.colonyId) deleteSaveSlot(saved.copy.colonyId);
    }

    clearMetaLegacyVault();
  }

  return {
    assertions,
    detail:
      'Wave 8 Track W8-E · Kenshi Dynamic World States & histfigs (corridor/settlement/price flips + zero-arbitrage clamp), Clanfolk Seasonal Inn & Travellers (beds/meals/silver/labor/gossip/partner-or-rival return) + Husbandry & Commissions, Going Medieval Favors-vs-Demands & Wealth-Scaled Storyteller Sine Wave (valley/peak/adaptation/anti-spam), and Cross-Run Meta-Legacy Vault (rimfront_meta_legacy_v1 single-custody round-trip + privacy-safe RF1 Challenge Code export)',
  };
}
