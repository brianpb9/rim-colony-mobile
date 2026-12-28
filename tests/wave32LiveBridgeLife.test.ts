import fs from 'node:fs';
import path from 'node:path';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES } from '../src/game/constants';
import { stepSimulation } from '../src/game/engine';
import {
  getLiveAiMindStream,
  getLiveArchitectCleanerNightlifeState,
  getLiveFrontierTransport,
  getLiveFrontierTransportState,
  getLiveGovernmentCivilWarState,
  getLiveIdeoligion,
  getLiveMayorPetsState,
  getLiveNightlifeAndCleanerSummary,
  getLivePetsAndMayorSummary,
  getLiveRegimeAndCivilWar,
  resolveLiveCivilWar,
  setLiveArchitectCleanerNightlifeState,
  setLiveFrontierTransportState,
  setLiveGovernmentCivilWarState,
  setLiveIdeoligion,
  setLiveMayorPetsState,
  stepLiveRuntimeBridge,
} from '../src/game/liveRuntimeBridge';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import {
  assignHorseMount,
  attemptTameHorse,
  buildFishingPier,
  buildTransportVehicle,
  dispatchTransportExpedition,
  spawnWildHorses,
} from '../src/game/systems/frontierTransport';
import {
  GOVERNMENT_REGIMES,
  type CivilWarResolution,
  type GovernmentRegimeId,
} from '../src/game/systems/governmentCivilWar';
import { adoptCompanionPet } from '../src/game/systems/mayorPetsAndCivDrive';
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

function makeWave32Colony(seed = 320101, day = 10, hour = 12): GameState {
  const s = createInitialGameState(
    `Wave32Life-${seed}`,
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
  );
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  s.day = day;
  s.hour = hour;
  s.season = 'spring';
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

  s.resources.wood = 240;
  s.resources.stone = 160;
  s.resources.steel = 220;
  s.resources.meal = 40;
  s.resources.raw_food = 50;
  s.resources.medicine = 14;
  s.resources.silver = 300;
  s.resources.component = 10;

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

  s.tiles[cy][cx].structure = { type: 'tavern_bar', hp: STRUCTURES.tavern_bar.maxHp, maxHp: STRUCTURES.tavern_bar.maxHp };
  s.tiles[cy][cx + 1].structure = { type: 'campfire', hp: 80, maxHp: 80 };
  s.tiles[cy][cx - 1].structure = { type: 'bed', hp: 90, maxHp: 90 };
  s.tiles[cy - 1][cx].structure = { type: 'med_bed', hp: 100, maxHp: 100 };
  s.tiles[cy + 1][cx].structure = { type: 'stove', hp: 100, maxHp: 100 };
  s.tiles[cy][cx + 2].terrain = 'wood_floor';
  s.tiles[cy][cx + 3].terrain = 'stone_floor';

  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    p.x = cx + 0.5 + (i - 1) * 0.6;
    p.y = cy + 1.5;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.downed = false;
    p.dead = false;
    p.drafted = false;
    p.food = 88;
    p.rest = 85;
    p.joy = 65;
    p.social = 70;
    p.mood = 72;
    p.mentalBreakUntil = 0;
    p.illness = null;
    p.carrying = null;
    p.path = [];
    p.job = { type: 'idle', label: 'Idle' };
  }
  if (s.pawns[0]) {
    s.mayorId = s.pawns[0].id;
    s.pawns[0].isMayor = true;
  }

  markGridDirty(s);
  return s;
}

export function runWave32LiveBridgeLifeTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: boolean, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`[Wave32LiveBridgeLife] ${msg}`);
  };

  const restoreLs = ensureTestLocalStorage();
  const createdSlotIds: string[] = [];

  try {
    // 1. Static determinism audit: 0 Math.random() in src/game/liveRuntimeBridge.ts
    const bridgeSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/liveRuntimeBridge.ts'),
      'utf8'
    );
    const bridgeSrcNoComments = bridgeSrc
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    const mathRandomHits = bridgeSrcNoComments.match(/Math\.random\s*\(/g) ?? [];
    check(
      mathRandomHits.length === 0,
      `liveRuntimeBridge.ts must have 0 Math.random() calls (found ${mathRandomHits.length})`
    );

    // 2. Day 1-7 Untouched Guard & Pure Read-Only Getters
    const early = makeWave32Colony(320102, 5, 20);
    const rawFoodBefore = early.resources.raw_food;
    const mealBefore = early.resources.meal;
    const woodBefore = early.resources.wood;

    // Pure read-only getters must not attach wave32Life
    const earlyRegime = getLiveRegimeAndCivilWar(early);
    const earlyPets = getLivePetsAndMayorSummary(early);
    const earlyTransport = getLiveFrontierTransport(early);
    const earlyNightlife = getLiveNightlifeAndCleanerSummary(early);
    check(earlyRegime.regimeId === 'communal_collective', 'Default regime should be communal_collective');
    check(earlyRegime.availableResolutions.length === 4, 'Must expose all 4 civil war resolutions');
    check(earlyPets.livingPetCount === 0, 'Fresh colony should have 0 companion pets');
    check(earlyTransport.fleetSize === 0, 'Fresh colony should have 0 fleet vehicles');
    check(earlyNightlife.isEveningWindow === true, 'Hour 20 should be inside evening leisure window');
    check(
      !('wave32Life' in (early as unknown as Record<string, unknown>)),
      'Read-only getters must never mutate GameState'
    );

    stepLiveRuntimeBridge(early, 1 / 30);
    check(
      !('wave32Life' in (early as unknown as Record<string, unknown>)),
      'Day 1-7 bridge ticks must not initialize wave32Life'
    );
    const earlyNightlifeAfter = getLiveNightlifeAndCleanerSummary(early);
    check(
      earlyNightlifeAfter.totalAleConsumed === 0 && earlyNightlifeAfter.totalMealsConsumed === 0,
      `Day 1-7 bridge ticks must not run nightlife or consume provisions (ale=${earlyNightlifeAfter.totalAleConsumed}, meals=${earlyNightlifeAfter.totalMealsConsumed}, raw=${early.resources.raw_food}/${rawFoodBefore}, meal=${early.resources.meal}/${mealBefore}, wood=${early.resources.wood}/${woodBefore})`
    );

    // 3. LIVE Evening Tavern Nightlife (19:00-23:30) + Morning Hangover (06:00-09:00) + AiMindStream
    const nightColony = makeWave32Colony(320103, 10, 19);
    const acnInit = getLiveArchitectCleanerNightlifeState(nightColony);
    acnInit.tavernCellar.aleServings = 14;
    setLiveArchitectCleanerNightlifeState(nightColony, acnInit);

    const thoughtsBeforeNight = getLiveAiMindStream(nightColony).thoughts.length;
    for (const h of [19, 20, 21, 22, 23]) {
      nightColony.hour = h;
      nightColony.gameTime = nightColony.day * SECONDS_PER_DAY + (h / 24) * SECONDS_PER_DAY;
      stepLiveRuntimeBridge(nightColony, 1 / 30);
    }

    const nightSummary = getLiveNightlifeAndCleanerSummary(nightColony);
    const nightMind = getLiveAiMindStream(nightColony);
    check(nightSummary.totalAleConsumed > 0, `Evening nightlife must consume real Frontier Ale (got ${nightSummary.totalAleConsumed})`);
    check(nightSummary.aleServings < 14, 'Cellar Frontier Ale stock must decrease when poured');
    check(nightSummary.activeNightlifeCount > 0, 'Evening nightlife must have active revellers');
    check(
      nightSummary.recentChronicleLines.length > 0 || nightSummary.recentBanterLines.length > 0,
      'Evening nightlife must record chronicle or banter lines'
    );
    check(
      nightMind.thoughts.length > thoughtsBeforeNight,
      'Evening nightlife must record grounded thoughts into AiMindStream'
    );
    check(
      (nightColony.campNews?.entries.length ?? 0) > 0,
      'Evening nightlife must record grounded lines into colony Chronicle (campNews)'
    );

    // Morning hangover next day at 07:00, then recovery at 10:00
    nightColony.day = 11;
    nightColony.hour = 7;
    nightColony.gameTime = nightColony.day * SECONDS_PER_DAY + (7 / 24) * SECONDS_PER_DAY;
    stepLiveRuntimeBridge(nightColony, 1 / 30);
    const morningSummary = getLiveNightlifeAndCleanerSummary(nightColony);
    check(morningSummary.isMorningHangoverWindow === true, '07:00 must be in morning hangover window');
    check(
      morningSummary.hungoverCount >= 1,
      `After 5 evening rounds of Frontier Ale, at least 1 reveller must trigger mild morning hangover (got ${morningSummary.hungoverCount})`
    );

    nightColony.hour = 10;
    nightColony.gameTime = nightColony.day * SECONDS_PER_DAY + (10 / 24) * SECONDS_PER_DAY;
    stepLiveRuntimeBridge(nightColony, 1 / 30);
    const recoveredSummary = getLiveNightlifeAndCleanerSummary(nightColony);
    check(recoveredSummary.hungoverCount === 0, 'Hangover must clear cleanly by 10:00');

    // 4. LIVE Post-Raid Cleaner Sweeps & Civic Pride
    const cleanColony = makeWave32Colony(320104, 12, 11);
    const cx = Math.floor(cleanColony.width / 2);
    const cy = Math.floor(cleanColony.height / 2);
    // Simulate post-raid filth/blood around hospital & kitchen
    cleanColony.tiles[cy - 1][cx].filth = 0.85;
    cleanColony.tiles[cy + 1][cx].filth = 0.75;
    cleanColony.tiles[cy][cx].filth = 0.65;
    cleanColony.raidsDefeated = (cleanColony.raidsDefeated ?? 0) + 1;

    for (const h of [11, 12, 13]) {
      cleanColony.hour = h;
      cleanColony.gameTime = cleanColony.day * SECONDS_PER_DAY + (h / 24) * SECONDS_PER_DAY;
      stepLiveRuntimeBridge(cleanColony, 1 / 30);
    }
    const cleanSummary = getLiveNightlifeAndCleanerSummary(cleanColony);
    check(cleanSummary.cleanerName !== null, 'Post-raid cleaner must be assigned');
    check(
      cleanSummary.totalTilesScrubbed > 0 && cleanSummary.totalFilthRemoved > 0,
      `Cleaner must scrub post-raid filth (scrubbed=${cleanSummary.totalTilesScrubbed}, removed=${cleanSummary.totalFilthRemoved})`
    );
    check(
      cleanSummary.civicPrideScore >= 0 && cleanSummary.cleanlinessScore > 50,
      `Cleaner summary must track civic pride (${cleanSummary.civicPrideScore}) and cleanliness (${cleanSummary.cleanlinessScore})`
    );

    // 5. LIVE Regimes & Religious Civil Wars (Church of Dawn vs Singularity AI Cult + All 4 Resolutions)
    const allRegimes: GovernmentRegimeId[] = [
      'frontier_republic',
      'noble_monarchy',
      'communal_collective',
      'authoritarian_dictatorship',
      'theocratic_synod',
      'ai_technocracy',
    ];
    check(
      allRegimes.every((r) => Boolean(GOVERNMENT_REGIMES[r])),
      'All 6 political regimes must be defined in GOVERNMENT_REGIMES'
    );

    // Test Dictator drift + Church of Dawn vs Singularity AI Cult escalation
    const govColony = makeWave32Colony(320105, 14, 10);
    const faith = getLiveIdeoligion(govColony);
    faith.colonyCreed = 'church_of_dawn';
    for (let i = 0; i < govColony.pawns.length; i++) {
      const p = govColony.pawns[i];
      faith.colonists[p.id] = {
        creedId: i === 0 ? 'church_of_dawn' : 'church_of_singularity',
        certainty: 90,
        worshipNeed: 80,
        lastWorshipDay: 13,
      };
    }
    setLiveIdeoligion(govColony, faith);

    const govInit = getLiveGovernmentCivilWarState(govColony);
    govInit.government.emergencyPowersActive = true;
    govInit.government.publicLegitimacy = 32;
    setLiveGovernmentCivilWarState(govColony, govInit);

    // Step 4 days so dictator drift rises and Church of Dawn vs Singularity AI Cult escalates
    for (let d = 14; d <= 17; d++) {
      govColony.day = d;
      govColony.hour = 10;
      govColony.gameTime = d * SECONDS_PER_DAY + (10 / 24) * SECONDS_PER_DAY;
      stepLiveRuntimeBridge(govColony, 1 / 30);
    }

    const govSummary = getLiveRegimeAndCivilWar(govColony);
    check(govSummary.dictatorshipDrift > 0, `Emergency powers + low legitimacy must drive dictator drift (got ${govSummary.dictatorshipDrift})`);
    check(govSummary.factionsCount >= 2, `Church of Dawn vs Singularity AI Cult must form >= 2 factions (got ${govSummary.factionsCount})`);
    check(govSummary.conflictTension > 0, `Sectarian friction must raise conflict tension (got ${govSummary.conflictTension})`);

    // Verify all 4 resolutions cleanly on cloned crisis states
    const resolutions: CivilWarResolution[] = [
      'charter_of_tolerance',
      'exile_rebel_leader',
      'regime_overthrow',
      'armed_suppression',
    ];
    for (const resolution of resolutions) {
      const testCol = makeWave32Colony(320200 + resolutions.indexOf(resolution), 18, 12);
      const snapshotState = getLiveGovernmentCivilWarState(govColony);
      setLiveGovernmentCivilWarState(testCol, snapshotState);
      const res = resolveLiveCivilWar(testCol, resolution);
      const post = getLiveRegimeAndCivilWar(testCol);
      check(res.resolution === resolution, `Resolution ${resolution} must execute cleanly`);
      check(post.civilWarActive === false, `After ${resolution}, civil war must no longer be active`);
      if (resolution === 'charter_of_tolerance') {
        check(post.regimeId === 'frontier_republic', 'Charter of Tolerance must establish Frontier Republic');
      } else if (resolution === 'exile_rebel_leader') {
        check(
          res.exiledLeaderProfile !== null && post.exiledLeadersCount >= 1,
          'Exile Rebel Leader must record ExiledLeaderProfile'
        );
      } else if (resolution === 'regime_overthrow') {
        check(
          post.regimeId === 'ai_technocracy' || post.regimeId === 'theocratic_synod' || post.regimeId === 'frontier_republic',
          `Regime Overthrow must install rebel regime (got ${post.regimeId})`
        );
      } else if (resolution === 'armed_suppression') {
        check(
          res.casualtyReport.barricadesDestroyed >= 0 && res.chronicle.length > 0,
          'Armed Suppression must emit grounded chronicle report'
        );
      }
    }

    // 6. LIVE Companion Pets & Frontier Transport Daily Ticks
    const lifeColony = makeWave32Colony(320106, 15, 10);
    const p0 = lifeColony.pawns[0];
    const p1 = lifeColony.pawns[1] ?? p0;

    // Adopt real companion pets (Tracker Dog + Hauling Husky + Hearth Cat)
    const mpState = getLiveMayorPetsState(lifeColony);
    const petPool = { raw_food: lifeColony.resources.raw_food };
    const dogRes = adoptCompanionPet(
      mpState.pets,
      {
        species: 'tracker_dog',
        name: 'Scout',
        bondedMasterId: p0.id,
        bondedMasterName: p0.name,
        day: 15,
      },
      petPool
    );
    const huskyRes = adoptCompanionPet(
      dogRes.pets,
      {
        species: 'hauling_husky',
        name: 'Koda',
        bondedMasterId: p1.id,
        bondedMasterName: p1.name,
        day: 15,
      },
      dogRes.remainingResources ?? petPool
    );
    const catRes = adoptCompanionPet(
      huskyRes.pets,
      {
        species: 'hearth_cat',
        name: 'Miso',
        bondedMasterId: p0.id,
        bondedMasterName: p0.name,
        day: 15,
      },
      huskyRes.remainingResources ?? petPool
    );
    check(dogRes.ok && huskyRes.ok && catRes.ok, 'Real companion pet adoption must succeed');
    mpState.pets = catRes.pets;
    lifeColony.resources.raw_food = catRes.remainingResources?.raw_food ?? lifeColony.resources.raw_food;
    setLiveMayorPetsState(lifeColony, mpState);

    // Build Fishing Pier, tame & mount Wild Horse, build & dispatch Caravan Wagon
    const ftState = getLiveFrontierTransportState(lifeColony);
    const pierRes = buildFishingPier(lifeColony.resources, { hasWaterAccess: true, tileX: 10, tileY: 10 });
    check(pierRes.ok && pierRes.pier !== null, 'Fishing pier build must succeed with real wood/steel');
    ftState.fishingPier = pierRes.pier;

    const wild = spawnWildHorses(320106, 2);
    // Attempt deterministic taming until first horse tamed
    for (let attempt = 0; attempt < 12 && !wild[0].tamed; attempt++) {
      attemptTameHorse(wild[0], 14, lifeColony.resources.raw_food, 320106 + attempt);
      if (lifeColony.resources.raw_food >= 4) lifeColony.resources.raw_food -= 4;
    }
    wild[0].tamed = true;
    assignHorseMount(p0.id, wild[0], wild);
    ftState.horses = wild;

    const wagonRes = buildTransportVehicle(
      ftState.fleet,
      lifeColony.resources,
      ['sailing_wagons'],
      'horse_wagon',
      {
        hasRiverAccess: true,
        tamedHorsesCount: 1,
        currentDay: 15,
        customName: 'Ironwood Wagon',
      }
    );
    check(wagonRes.ok && wagonRes.vehicle !== null, `Caravan wagon build must succeed with real resources (${wagonRes.reason ?? ''})`);
    const dispRes = dispatchTransportExpedition(
      ftState.fleet,
      wagonRes.vehicle!.id,
      12,
      0,
      80,
      { departDay: 15, destinationLabel: 'Northridge Outpost' }
    );
    check(dispRes.ok, `Transport expedition dispatch must succeed (${dispRes.reason ?? ''})`);
    setLiveFrontierTransportState(lifeColony, ftState);

    const rawFoodBeforePetsDay = lifeColony.resources.raw_food;
    // Step across Days 15 -> 20 so pets feed/train and wagon completes its expedition
    for (let d = 15; d <= 20; d++) {
      lifeColony.day = d;
      lifeColony.hour = 10;
      lifeColony.gameTime = d * SECONDS_PER_DAY + (10 / 24) * SECONDS_PER_DAY;
      stepLiveRuntimeBridge(lifeColony, 1 / 30);
    }

    const petsSummary = getLivePetsAndMayorSummary(lifeColony);
    const transportSummary = getLiveFrontierTransport(lifeColony);
    check(petsSummary.livingPetCount === 3, `All 3 companion pets must stay alive and fed (got ${petsSummary.livingPetCount})`);
    check(
      lifeColony.resources.raw_food < rawFoodBeforePetsDay,
      'Daily companion pet care must deduct real raw_food upkeep (zero freebies)'
    );
    check(
      petsSummary.bonuses.earlyWarningDetectionBonusPct > 0 &&
        petsSummary.bonuses.dailyHaulBatchesToIndoorDepot > 0 &&
        petsSummary.bonuses.pantrySpoilageReductionPct > 0,
      'Live pet summary must expose real recon, hauling, and pantry spoilage bonuses'
    );
    check(transportSummary.fishingPierBuilt === true, 'Transport summary must report built Fishing Pier');
    check(
      transportSummary.tamedHorses >= 1 && transportSummary.mountedMapSpeedMultiplier > 1.0,
      `Transport summary must report tamed horse & mounted speed bonus (got ${transportSummary.mountedMapSpeedMultiplier})`
    );
    check(
      transportSummary.completedExpeditions >= 1 && transportSummary.totalCargoDeliveredKg >= 80,
      `Fleet transit must complete live on daily bridge ticks (completed=${transportSummary.completedExpeditions}, cargo=${transportSummary.totalCargoDeliveredKg})`
    );

    // 7. Full Autopilot Day-61 Save/Reload strictly < 116 KB (< 120 KB Suite 138 gate!)
    const autoColony = makeWave32Colony(320107, 61, 20);
    autoColony.colonyId = `wave32_save_${Date.now()}`;
    createdSlotIds.push(autoColony.colonyId);
    startHandsFree(autoColony);
    activateAutopilot(autoColony);

    // Populate all 4 Wave 32 systems on the Day 61 Autopilot colony
    setLiveArchitectCleanerNightlifeState(autoColony, getLiveArchitectCleanerNightlifeState(nightColony));
    setLiveGovernmentCivilWarState(autoColony, getLiveGovernmentCivilWarState(govColony));
    setLiveMayorPetsState(autoColony, getLiveMayorPetsState(lifeColony));
    setLiveFrontierTransportState(autoColony, getLiveFrontierTransportState(lifeColony));

    // Step live simulation on Day 61 -> 62
    for (let step = 0; step < 25; step++) {
      stepSimulation(autoColony, 0.25);
    }
    stopAutopilot(autoColony);

    const saveRes = saveGame(autoColony);
    check(saveRes.ok, `Day 61 Autopilot saveGame must succeed (${saveRes.error ?? ''})`);
    const saveKb = (saveRes.bytes ?? 0) / 1024;
    check(
      (saveRes.bytes ?? 0) < 116 * 1024,
      `Full Day 61 Autopilot save with Wave 32 life systems must stay strictly < 116 KB (got ${saveKb.toFixed(1)} KB)`
    );

    const reloaded = loadSaveSlot(autoColony.colonyId);
    check(reloaded !== null, 'loadSaveSlot must restore Day 61 Wave 32 colony');
    if (reloaded) {
      const rRegime = getLiveRegimeAndCivilWar(reloaded);
      const rPets = getLivePetsAndMayorSummary(reloaded);
      const rTransport = getLiveFrontierTransport(reloaded);
      const rNightlife = getLiveNightlifeAndCleanerSummary(reloaded);
      check(rPets.livingPetCount === 3, `Reloaded colony must preserve 3 companion pets (got ${rPets.livingPetCount})`);
      check(rTransport.fishingPierBuilt && rTransport.fleetSize >= 1, 'Reloaded colony must preserve Frontier Transport pier & fleet');
      check(rRegime.factionsCount >= 2, 'Reloaded colony must preserve political/religious factions');
      check(rNightlife.totalAleConsumed > 0, 'Reloaded colony must preserve nightlife cellar history');
    }

    // 8. 30Hz === 60Hz Deterministic Parity on Day 12 -> 13 (Evening Nightlife + Cleaner + Daily Systems)
    const runParity = (hz: 30 | 60) => {
      const col = makeWave32Colony(320999, 12, 19);
      const acn = getLiveArchitectCleanerNightlifeState(col);
      acn.tavernCellar.aleServings = 10;
      setLiveArchitectCleanerNightlifeState(col, acn);
      const midX = Math.floor(col.width / 2);
      const midY = Math.floor(col.height / 2);
      col.tiles[midY][midX].filth = 0.7;

      const dt = 1 / hz;
      const totalSeconds = 40; // ~8 in-game hours (19:00 -> 03:00 next day, crossing daily boundary!)
      const ticks = totalSeconds * hz;
      for (let i = 0; i < ticks; i++) {
        stepSimulation(col, dt);
      }
      return {
        day: col.day,
        wood: col.resources.wood,
        meal: col.resources.meal,
        rawFood: col.resources.raw_food,
        regime: getLiveRegimeAndCivilWar(col),
        pets: getLivePetsAndMayorSummary(col),
        transport: getLiveFrontierTransport(col),
        nightlife: getLiveNightlifeAndCleanerSummary(col),
      };
    };

    const r30 = runParity(30);
    const r60 = runParity(60);
    check(
      r30.day === r60.day &&
        r30.wood === r60.wood &&
        r30.meal === r60.meal &&
        r30.rawFood === r60.rawFood,
      `30Hz vs 60Hz core resources/day must match exactly (30Hz=${JSON.stringify({ d: r30.day, w: r30.wood, m: r30.meal })}, 60Hz=${JSON.stringify({ d: r60.day, w: r60.wood, m: r60.meal })})`
    );
    check(
      r30.nightlife.totalAleConsumed === r60.nightlife.totalAleConsumed &&
        r30.nightlife.totalTilesScrubbed === r60.nightlife.totalTilesScrubbed &&
        r30.regime.dictatorshipDrift === r60.regime.dictatorshipDrift &&
        r30.regime.publicLegitimacy === r60.regime.publicLegitimacy &&
        r30.pets.livingPetCount === r60.pets.livingPetCount &&
        r30.transport.completedExpeditions === r60.transport.completedExpeditions,
      '30Hz vs 60Hz Wave 32 live bridge summaries must match bit-for-bit'
    );

    return {
      assertions,
      detail: `Wave 32 live bridge life verified (nightlife+hangover, cleaner, 6 regimes+4 civil-war resolutions, pets+transport, save=${saveKb.toFixed(1)}KB < 116KB, 30Hz===60Hz parity, 0 Math.random()).`,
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
