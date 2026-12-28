import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { queueWeapon, weaponQueue } from '../src/game/ai/weaponOrders';
import { markGridDirty } from '../src/game/colonyIndex';
import { ROOM_PREFABS, STRUCTURES } from '../src/game/constants';
import {
  getAmbientTemperature,
  getColonyPower,
  startShipLaunch,
  stepSimulation,
} from '../src/game/engine';
import {
  getLiveColonyRuntimeSnapshot,
  stepAutopilotCultureAndRelics,
  stepLiveRuntimeBridge,
} from '../src/game/liveRuntimeBridge';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { getCivicPolitics16State } from '../src/game/social/civicPolitics16';
import {
  adoptColonyTradition,
  getActiveColonyTraditions,
  originateOpinionClaim,
} from '../src/game/social/societyLegacy16';
import { deleteSaveSlot, saveGame } from '../src/game/storage';
import type { GameState, Structure } from '../src/game/types';
import {
  ensureGeopoliticsLegacy17,
  getWorldFrontlineEvents,
} from '../src/game/world/geopoliticsLegacy17';
import {
  awardFrontierRelic,
  getInstalledRelicsSummary,
  getRelicEffectModifiers,
  installFrontierRelic,
  stepLivingWorldDay,
} from '../src/game/world/livingWorld';

const FORBIDDEN_RAW_TOKENS =
  /\[Histfig\]|\bHISTFIG\b|\(alive\)|\(dead\)|\(imprisoned\)|\(exiled\)|\boutlander_union\b|\bstarfarer_guild\b|\bbloodclaw_pirates\b|\bmechanoid_hive\b|\bcor_[a-z_]+\b|\bhf_[a-z_]+\b|\bnode_[a-z_]+\b|\barchon_solar_lens\b|\bcryo_seed_vault\b|\borbital_star_compass\b|\biron_guild_oath\b|\bfrontier_hospitality\b|\bhearth_storytellers\b|\bvigilant_militia\b/i;

function isCleanEnglish(text: string): boolean {
  return (
    typeof text === 'string' &&
    text.trim().length > 0 &&
    !/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(text) &&
    !FORBIDDEN_RAW_TOKENS.test(text)
  );
}

function makeFixture(
  seed = 200101,
  opts: {
    biome?: GameState['biome'];
    day?: number;
    hour?: number;
    season?: GameState['season'];
    withForge?: boolean;
  } = {}
): GameState {
  const biome = opts.biome ?? 'temperate';
  const s = runWithClock({ rng: seed, sequence: 20000, remainder: 0 }, () =>
    createInitialGameState(
      'Solstice Reach',
      biome,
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
  s.pawns = s.pawns.filter((p) => p.faction === 'colony').slice(0, 3);
  const initDay = opts.day ?? 1;
  const initHour = opts.hour ?? 12;
  const initGameTime = Math.max(0, (((initDay - 1) * 24 + initHour - 7.5) / 24) * 120);
  Object.assign(s, {
    day: initDay,
    hour: initHour,
    season: opts.season ?? 'spring',
    gameTime: initGameTime,
    speed: 1,
    groundItems: [],
    crashPods: [],
    nextEventAt: 1e7,
    weather: { type: 'clear', endsAt: 1e7 },
    weaponStash: {},
    artisanContracts: [],
    defense: undefined,
    pendingRaidNegotiation: null,
  });
  Object.assign(s.resources, {
    wood: 90,
    steel: 60,
    stone: 45,
    raw_food: 24,
    meal: 30,
    medicine: 8,
    silver: 120,
  });

  for (const row of s.tiles) {
    for (const t of row) {
      Object.assign(t, {
        terrain: 'grass',
        natural: 'none',
        naturalHp: 0,
        cropGrowth: 0,
        crop: undefined,
        cropPlan: undefined,
        zone: 'none',
        zonePolicy: undefined,
        designation: 'none',
        structure: null,
        blueprint: null,
        fire: 0,
        filth: 0,
      });
    }
  }

  const { x, y } = s.landing!;
  const place = (dx: number, dy: number, type: Structure['type']) => {
    const hp = STRUCTURES[type].maxHp;
    s.tiles[y + dy][x + dx].structure = { type, hp, maxHp: hp };
  };

  place(0, 0, 'campfire');
  place(2, 0, 'table');
  if (opts.withForge) {
    place(3, 0, 'forge');
  }
  const dorm = ROOM_PREFABS.find((p) => p.id === 'dorm_3bed')!;
  for (const c of dorm.cells) {
    place(c.dx - 2, c.dy - 6, c.structure as Structure['type']);
  }
  s.tiles[y + 2][x - 1].zone = 'stockpile';
  s.tiles[y + 2][x].zone = 'stockpile';

  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    Object.assign(p, {
      x: x + i + 0.5,
      y: y + 1.5,
      hp: 100,
      maxHp: 100,
      dead: false,
      downed: false,
      drafted: false,
      bleeding: 0,
      food: 92,
      rest: 92,
      joy: 88,
      mood: 84,
      mentalBreakUntil: 0,
      carrying: null,
      awayOnExpeditionId: undefined,
      job: { type: 'idle', label: 'Idle' },
      path: [],
      age: 26 + i * 2,
      isYouth: false,
    });
  }

  markGridDirty(s);
  return s;
}

export function runWave20LiveCultureRelicsTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, label: string) => {
    if (!cond) {
      throw new Error(`[wave20LiveCultureRelics] Assertion failed: ${label}`);
    }
    assertions += 1;
  };

  // =========================================================================
  // 1. Daily rollover advances traditions/hearings & frontline events without double-stepping
  // =========================================================================
  {
    const s = makeFixture(200101, { day: 1, hour: 10, withForge: true });
    s.raidsDefeated = 1; // Unlocks vigilant_militia as well
    // Adopt vigilant_militia manually to verify its +4 daily stress NEVER double-applies on same day
    const adoptRes = adoptColonyTradition(s, 'vigilant_militia');
    check(adoptRes.ok, 'vigilant_militia adopts cleanly when raid defense milestone is met');

    // Day 1 rollover via liveRuntimeBridge
    stepLiveRuntimeBridge(s);
    const cp = getCivicPolitics16State(s);
    check(cp.lastCultureStepDay === 1, 'Day 1 bridge rollover steps cultural traditions & hearings once');
    check(
      getWorldFrontlineEvents(s).length === 0,
      'Day 1 rollover does NOT fire frontline events prematurely (worldDay < 2)'
    );

    const stressAfterFirstDay1 = s.pawns.map((p) => p.psychology?.stress ?? 0);
    // Step again 25s later on the SAME Day 1 -> must NOT double-step
    s.gameTime += 25;
    stepLiveRuntimeBridge(s);
    const stressAfterSecondDay1 = s.pawns.map((p) => p.psychology?.stress ?? 0);
    check(
      stressAfterFirstDay1.every((v, i) => v === stressAfterSecondDay1[i]),
      'Same-day coarse bridge tick does NOT double-apply daily tradition stress'
    );
    check(cp.lastCultureStepDay === 1, 'Same-day bridge tick preserves lastCultureStepDay === 1');

    // Roll over to Day 2 -> frontline events fire once, traditions step once
    s.day = 2;
    s.gameTime += 120;
    stepLiveRuntimeBridge(s);
    const geo = ensureGeopoliticsLegacy17(s);
    const eventsAfterDay2Bridge = getWorldFrontlineEvents(s);
    check(cp.lastCultureStepDay === 2, 'Day 2 rollover advances lastCultureStepDay to 2');
    check(
      eventsAfterDay2Bridge.length === 1,
      `Day 2 rollover triggers first world frontline event (got ${eventsAfterDay2Bridge.length})`
    );
    check(
      geo.lastFrontlineEventWorldDay === 2,
      `Day 2 frontline world day stamped accurately (got ${geo.lastFrontlineEventWorldDay})`
    );

    // Calling stepLivingWorldDay AND stepLiveRuntimeBridge again on Day 2 must NOT double-step frontline events
    stepLivingWorldDay(s, () => {});
    s.gameTime += 25;
    stepLiveRuntimeBridge(s);
    check(
      getWorldFrontlineEvents(s).length === 1,
      'Same-day stepLivingWorldDay + stepLiveRuntimeBridge never double-steps frontline events'
    );

    // Roll forward across 30 days to verify strict array bounding
    for (let d = 3; d <= 32; d++) {
      s.day = d;
      s.gameTime += 120;
      stepLiveRuntimeBridge(s);
    }
    check(
      getWorldFrontlineEvents(s).length <= 6 && getWorldFrontlineEvents(s).length >= 3,
      `Long-horizon frontlineEvents stays bounded <= 6 (got ${getWorldFrontlineEvents(s).length})`
    );
    check(
      (cp.hearingHistory?.length ?? 0) <= 6,
      'Long-horizon hearingHistory stays strictly <= 6'
    );
    check(
      (cp.readyTraditionNotified?.length ?? 0) <= 4,
      'Long-horizon readyTraditionNotified stays strictly <= 4'
    );
    check(
      (s.campNews?.entries.length ?? 0) <= 24,
      'Long-horizon campNews entries stay bounded <= 24'
    );
    check(
      (s.worldNews?.length ?? 0) <= 8,
      'Long-horizon worldNews stays bounded <= 8'
    );
  }

  // =========================================================================
  // 2. Archon Solar Lens increases real daytime solar watts by +15% (0% at night / without relic)
  // =========================================================================
  {
    const s = makeFixture(200201, { day: 6, hour: 12 });
    const { x, y } = s.landing!;
    const place = (dx: number, dy: number, type: Structure['type']) => {
      const hp = STRUCTURES[type].maxHp;
      s.tiles[y + dy][x + dx].structure = { type, hp, maxHp: hp };
    };
    place(4, 0, 'solar_panel');
    markGridDirty(s);

    const baseNoon = getColonyPower(s);
    check(
      baseNoon.generated === 420,
      `Baseline 1 solar panel daytime output is 420W (got ${baseNoon.generated}W)`
    );

    // Discovered but NOT installed yet -> must give 0% bonus
    const awardRes = awardFrontierRelic(s, 'archon_solar_lens');
    check(awardRes.ok, 'archon_solar_lens awarded once');
    check(
      getRelicEffectModifiers(s).solarMult === 1,
      'Uninstalled archon_solar_lens has solarMult === 1'
    );
    check(
      getColonyPower(s).generated === 420,
      'Uninstalled archon_solar_lens gives 0% solar bonus'
    );

    // Install archon_solar_lens (real 10 Steel, 8 Stone cost)
    const steelBefore = s.resources.steel;
    const stoneBefore = s.resources.stone;
    const inst = installFrontierRelic(s, 'archon_solar_lens');
    check(inst.ok, 'archon_solar_lens installed with real resources');
    check(
      s.resources.steel === steelBefore - 10 && s.resources.stone === stoneBefore - 8,
      'archon_solar_lens installation deducts exact 10 Steel and 8 Stone'
    );

    const boostedNoon = getColonyPower(s);
    check(
      boostedNoon.generated === 483,
      `Installed archon_solar_lens boosts 1 solar panel by +15% to 483W (got ${boostedNoon.generated}W)`
    );

    // Nighttime -> 0W (0% bonus at night)
    s.hour = 2;
    const boostedNight = getColonyPower(s);
    check(
      boostedNight.generated === 0,
      `archon_solar_lens grants 0W at night (got ${boostedNight.generated}W)`
    );

    // Solar flare during daytime -> still 0W
    s.hour = 12;
    s.weather = { type: 'solar_flare', endsAt: s.gameTime + 100 };
    check(
      getColonyPower(s).generated === 0,
      'Solar flare still blocks solar power even with archon_solar_lens'
    );
    s.weather = { type: 'clear', endsAt: 1e7 };

    // Reactor readiness check (startShipLaunch):
    // Demand = 1 turret (150W) + 1 heater (90W) = 240W; reactor needs +200W = 440W total.
    // Without lens: 1 solar panel (420W) < 440W -> blocked. With lens: 483W >= 440W -> succeeds!
    const sNoLens = makeFixture(200202, { day: 6, hour: 12 });
    const sWithLens = makeFixture(200202, { day: 6, hour: 12 });
    for (const target of [sNoLens, sWithLens]) {
      const lx = target.landing!.x;
      const ly = target.landing!.y;
      const put = (dx: number, dy: number, type: Structure['type']) => {
        const hp = STRUCTURES[type].maxHp;
        target.tiles[ly + dy][lx + dx].structure = { type, hp, maxHp: hp };
      };
      put(4, 0, 'solar_panel');
      put(5, 0, 'turret');
      put(6, 0, 'heater');
      put(7, 0, 'ship_reactor');
      put(8, 0, 'ship_beam');
      put(9, 0, 'ship_beam');
      put(10, 0, 'ship_ai_core');
      put(8, -1, 'ship_engine');
      put(8, 1, 'ship_engine');
      put(9, -1, 'ship_casket');
      put(9, 1, 'ship_casket');
      put(10, -1, 'ship_casket');
      target.research.unlocked.starship = true;
      markGridDirty(target);
    }
    awardFrontierRelic(sWithLens, 'archon_solar_lens');
    installFrontierRelic(sWithLens, 'archon_solar_lens');

    check(
      startShipLaunch(sNoLens) === false,
      'Without archon_solar_lens, 420W solar cannot launch reactor needing 440W total'
    );
    check(
      startShipLaunch(sWithLens) === true,
      'With archon_solar_lens, 483W solar satisfies 440W reactor launch power check'
    );

    // Real daytime battery charging boost (+15% net solar surplus)
    const bNoLens = makeFixture(200203, { day: 6, hour: 11 });
    const bWithLens = makeFixture(200203, { day: 6, hour: 11 });
    for (const target of [bNoLens, bWithLens]) {
      const lx = target.landing!.x;
      const ly = target.landing!.y;
      target.tiles[ly][lx + 4].structure = {
        type: 'solar_panel',
        hp: STRUCTURES.solar_panel.maxHp,
        maxHp: STRUCTURES.solar_panel.maxHp,
      };
      target.tiles[ly][lx + 5].structure = {
        type: 'battery',
        hp: STRUCTURES.battery.maxHp,
        maxHp: STRUCTURES.battery.maxHp,
      };
      target.batteryCharge = 0;
      markGridDirty(target);
    }
    awardFrontierRelic(bWithLens, 'archon_solar_lens');
    installFrontierRelic(bWithLens, 'archon_solar_lens');
    stepSimulation(bNoLens, 5);
    stepSimulation(bWithLens, 5);
    const chargeRatio = (bWithLens.batteryCharge ?? 0) / Math.max(0.0001, bNoLens.batteryCharge ?? 0);
    check(
      Math.abs(chargeRatio - 1.15) < 0.01,
      `Daytime battery Wh charging scales by +15% with archon_solar_lens (ratio=${chargeRatio.toFixed(4)})`
    );
  }

  // =========================================================================
  // 3. Cryo Seed Vault boosts crop growth by +18% ONLY in winter/cold_snap/cold temp
  // =========================================================================
  {
    const runCropPair = (cfg: {
      biome: GameState['biome'];
      season: GameState['season'];
      weather: GameState['weather']['type'];
      installRelic: boolean;
      discoverOnly?: boolean;
    }) => {
      const a = makeFixture(200301, { biome: cfg.biome, day: 6, hour: 11, season: cfg.season });
      const b = makeFixture(200301, { biome: cfg.biome, day: 6, hour: 11, season: cfg.season });
      for (const target of [a, b]) {
        target.weather = { type: cfg.weather, endsAt: 1e7 };
        const tx = target.landing!.x - 4;
        const ty = target.landing!.y + 4;
        target.tiles[ty][tx].terrain = 'grass';
        target.tiles[ty][tx].natural = 'crop_rice';
        target.tiles[ty][tx].crop = 'rice';
        target.tiles[ty][tx].cropGrowth = 0.1;
        target.tiles[ty][tx].zone = 'grow';
        markGridDirty(target);
      }
      if (cfg.discoverOnly) {
        awardFrontierRelic(b, 'cryo_seed_vault');
      } else if (cfg.installRelic) {
        awardFrontierRelic(b, 'cryo_seed_vault');
        installFrontierRelic(b, 'cryo_seed_vault');
      }
      const mealBefore = b.resources.meal;
      const rawBefore = b.resources.raw_food;
      stepSimulation(a, 5);
      stepSimulation(b, 5);
      const tx = a.landing!.x - 4;
      const ty = a.landing!.y + 4;
      const deltaA = a.tiles[ty][tx].cropGrowth - 0.1;
      const deltaB = b.tiles[ty][tx].cropGrowth - 0.1;
      return {
        deltaA,
        deltaB,
        ratio: deltaB / Math.max(1e-9, deltaA),
        ambientTemp: getAmbientTemperature(b),
        freeFoodAdded: b.resources.meal > mealBefore || b.resources.raw_food > rawBefore,
      };
    };

    // Warm temperate spring -> ZERO effect
    const warm = runCropPair({
      biome: 'temperate',
      season: 'spring',
      weather: 'clear',
      installRelic: true,
    });
    check(warm.ambientTemp >= 4, `Warm temperate ambient temp >= 4°C (got ${warm.ambientTemp}°C)`);
    check(
      Math.abs(warm.ratio - 1.0) < 1e-6,
      `Cryo Seed Vault gives exact 0% growth boost in warm temperate spring (ratio=${warm.ratio.toFixed(6)})`
    );
    check(!warm.freeFoodAdded, 'Cryo Seed Vault adds zero free food in warm weather');

    // Winter -> exact +18% boost
    const winter = runCropPair({
      biome: 'temperate',
      season: 'winter',
      weather: 'clear',
      installRelic: true,
    });
    check(
      Math.abs(winter.ratio - 1.18) < 1e-4,
      `Cryo Seed Vault boosts winter crop growth by exact +18% (ratio=${winter.ratio.toFixed(4)})`
    );
    check(!winter.freeFoodAdded, 'Cryo Seed Vault adds zero free food in winter');

    // Cold snap in spring -> exact +18% boost
    const coldSnap = runCropPair({
      biome: 'temperate',
      season: 'spring',
      weather: 'cold_snap',
      installRelic: true,
    });
    check(
      Math.abs(coldSnap.ratio - 1.18) < 1e-4,
      `Cryo Seed Vault boosts cold_snap crop growth by exact +18% (ratio=${coldSnap.ratio.toFixed(4)})`
    );

    // Cold ambient temperature (< 4°C in tundra spring clear) -> exact +18% boost
    const coldTemp = runCropPair({
      biome: 'tundra',
      season: 'spring',
      weather: 'clear',
      installRelic: true,
    });
    check(
      coldTemp.ambientTemp < 4,
      `Tundra spring clear ambient temp < 4°C (got ${coldTemp.ambientTemp}°C)`
    );
    check(
      Math.abs(coldTemp.ratio - 1.18) < 1e-4,
      `Cryo Seed Vault boosts crop growth by +18% when temp < 4°C (ratio=${coldTemp.ratio.toFixed(4)})`
    );

    // Discovered but NOT installed in winter -> 0% boost
    const uninstalledWinter = runCropPair({
      biome: 'temperate',
      season: 'winter',
      weather: 'clear',
      installRelic: false,
      discoverOnly: true,
    });
    check(
      Math.abs(uninstalledWinter.ratio - 1.0) < 1e-6,
      `Uninstalled Cryo Seed Vault gives 0% boost even in winter (ratio=${uninstalledWinter.ratio.toFixed(6)})`
    );
  }

  // =========================================================================
  // 4. Autopilot organic tradition adoption & paid relic install respect buffers,
  //    manual mode, raids (incl. tribute withdrawal), critical food, & weaponQueue
  // =========================================================================
  {
    // 4a. Manual mode (!handsFreeActive) NEVER gets free hands-free actions (Suite 64)
    const manual = makeFixture(200401, { day: 7, hour: 10, withForge: true });
    stopAutopilot(manual);
    awardFrontierRelic(manual, 'archon_solar_lens');
    const manualSteelBefore = manual.resources.steel;
    const manualStoneBefore = manual.resources.stone;
    const manualRes = stepAutopilotCultureAndRelics(manual);
    check(
      manualRes.traditionReason === 'not_hands_free' &&
        manualRes.relicReason === 'not_hands_free' &&
        getActiveColonyTraditions(manual).length === 0 &&
        getInstalledRelicsSummary(manual).installedCount === 0 &&
        manual.resources.steel === manualSteelBefore &&
        manual.resources.stone === manualStoneBefore,
      'Manual mode never receives hands-free tradition adoption or relic installation'
    );

    // 4b. Autopilot Day 5 (< Day 6) holds off
    const early = makeFixture(200402, { day: 5, hour: 10, withForge: true });
    activateAutopilot(early, 'manual');
    awardFrontierRelic(early, 'archon_solar_lens');
    const earlyRes = stepAutopilotCultureAndRelics(early);
    check(
      earlyRes.traditionReason === 'too_early' && earlyRes.relicReason === 'too_early',
      'Autopilot holds off tradition adoption & relic install before Day 6'
    );

    // 4c. Autopilot Day 6 during active raid / tribute withdrawal holds off AND never touches tribute raider (Suite 13)
    const raided = makeFixture(200403, { day: 6, hour: 10, withForge: true });
    activateAutopilot(raided, 'manual');
    awardFrontierRelic(raided, 'archon_solar_lens');
    const tributeRaider = createColonist(
      raided.landing!.x + 6,
      raided.landing!.y,
      99,
      'pistol',
      new Set(raided.pawns.map((p) => p.name))
    );
    tributeRaider.id = 'raider_tribute_1';
    tributeRaider.faction = 'raider';
    tributeRaider.job = { type: 'walk', label: 'Leaving with tribute' };
    raided.pawns.push(tributeRaider);
    const raidedRes = stepAutopilotCultureAndRelics(raided);
    stepLiveRuntimeBridge(raided);
    check(
      raidedRes.traditionReason === 'emergency' && raidedRes.relicReason === 'emergency',
      'Autopilot holds off culture/relic actions while raiders are on map'
    );
    check(
      tributeRaider.job.label === 'Leaving with tribute' && !tributeRaider.fleeing,
      'Tribute-withdrawing raider job.label === "Leaving with tribute" is strictly untouched (Suite 13)'
    );

    // 4d. Critical food or downed colonist blocks autopilot actions
    const hungry = makeFixture(200404, { day: 6, hour: 10, withForge: true });
    activateAutopilot(hungry, 'manual');
    awardFrontierRelic(hungry, 'archon_solar_lens');
    hungry.resources.meal = 2;
    hungry.resources.raw_food = 0;
    const hungryRes = stepAutopilotCultureAndRelics(hungry);
    check(
      hungryRes.traditionReason === 'critical_food' && hungryRes.relicReason === 'critical_food',
      'Autopilot blocks tradition & relic actions when food is critical'
    );

    const downed = makeFixture(200405, { day: 6, hour: 10, withForge: true });
    activateAutopilot(downed, 'manual');
    awardFrontierRelic(downed, 'archon_solar_lens');
    downed.pawns[0].downed = true;
    const downedRes = stepAutopilotCultureAndRelics(downed);
    check(
      downedRes.traditionReason === 'emergency' && downedRes.relicReason === 'emergency',
      'Autopilot blocks tradition & relic actions when a colonist is downed'
    );

    // 4e. Pending weaponQueue orders block steel spend & autopilot actions (Suite 110)
    const forging = makeFixture(200406, { day: 6, hour: 10, withForge: true });
    activateAutopilot(forging, 'manual');
    awardFrontierRelic(forging, 'archon_solar_lens');
    forging.resources.steel = 80;
    forging.resources.stone = 60;
    const orderQueued = queueWeapon(forging, 'bow');
    check(orderQueued && weaponQueue(forging).length > 0, 'Weapon order queued on forge');
    const steelAfterOrder = forging.resources.steel;
    const stoneAfterOrder = forging.resources.stone;
    const forgingRes = stepAutopilotCultureAndRelics(forging);
    check(
      forgingRes.traditionReason === 'pending_weapon_orders' &&
        forgingRes.relicReason === 'pending_weapon_orders' &&
        forging.resources.steel === steelAfterOrder &&
        forging.resources.stone === stoneAfterOrder &&
        getInstalledRelicsSummary(forging).installedCount === 0,
      'Pending weaponQueue orders block Autopilot steel/stone spend for relic installation (Suite 110)'
    );

    // 4f. Insufficient steel (<35) or stone (<25) buffer blocks relic installation (zero freebies)
    const lowSteel = makeFixture(200407, { day: 6, hour: 10, withForge: true });
    activateAutopilot(lowSteel, 'manual');
    awardFrontierRelic(lowSteel, 'archon_solar_lens');
    lowSteel.resources.steel = 34;
    lowSteel.resources.stone = 30;
    const lowSteelRes = stepAutopilotCultureAndRelics(lowSteel);
    check(
      lowSteelRes.relicReason === 'insufficient_buffer' &&
        lowSteel.resources.steel === 34 &&
        lowSteel.resources.stone === 30 &&
        getInstalledRelicsSummary(lowSteel).installedCount === 0,
      'steel < 35 blocks Autopilot relic installation without spending resources'
    );

    const lowStone = makeFixture(200408, { day: 6, hour: 10, withForge: true });
    activateAutopilot(lowStone, 'manual');
    awardFrontierRelic(lowStone, 'archon_solar_lens');
    lowStone.resources.steel = 40;
    lowStone.resources.stone = 24;
    const lowStoneRes = stepAutopilotCultureAndRelics(lowStone);
    check(
      lowStoneRes.relicReason === 'insufficient_buffer' &&
        lowStone.resources.steel === 40 &&
        lowStone.resources.stone === 24 &&
        getInstalledRelicsSummary(lowStone).installedCount === 0,
      'stone < 25 blocks Autopilot relic installation without spending resources'
    );

    // 4g. No unlocked milestone & no discovered relic -> ZERO freebies!
    const noMilestones = makeFixture(200409, { day: 6, hour: 10, withForge: false });
    activateAutopilot(noMilestones, 'manual');
    noMilestones.resources.steel = 80;
    noMilestones.resources.stone = 60;
    const noMileRes = stepAutopilotCultureAndRelics(noMilestones);
    check(
      noMileRes.traditionAdopted === null &&
        noMileRes.traditionReason === 'no_eligible_tradition' &&
        noMileRes.relicInstalled === null &&
        noMileRes.relicReason === 'no_pending_relic' &&
        noMilestones.resources.steel === 80 &&
        noMilestones.resources.stone === 60,
      'Zero freebies: Autopilot never unlocks milestones or conjures relics'
    );

    // 4h. Happy path Day 6+ Autopilot with safe buffers (steel >= 35, stone >= 25) via liveRuntimeBridge
    const happy = makeFixture(200410, { day: 6, hour: 10, withForge: true });
    activateAutopilot(happy, 'manual');
    awardFrontierRelic(happy, 'archon_solar_lens');
    happy.resources.steel = 35;
    happy.resources.stone = 25;
    stepLiveRuntimeBridge(happy);
    check(
      getActiveColonyTraditions(happy).includes('iron_guild_oath'),
      'Autopilot Day 6+ organically adopts unlocked iron_guild_oath tradition'
    );
    check(
      getInstalledRelicsSummary(happy).installedIds.includes('archon_solar_lens'),
      'Autopilot Day 6+ installs discovered archon_solar_lens when buffers meet steel >= 35 & stone >= 25'
    );
    check(
      happy.resources.steel === 25 && happy.resources.stone === 17,
      `Autopilot paid real 10 Steel & 8 Stone for relic install (remaining steel=${happy.resources.steel}, stone=${happy.resources.stone})`
    );
    const sameDayAgain = stepAutopilotCultureAndRelics(happy);
    check(
      sameDayAgain.traditionReason === 'already_adopted_today' &&
        sameDayAgain.relicReason === 'already_installed_today',
      'Autopilot caps tradition adoption and relic installation to at most once per day'
    );
  }

  // =========================================================================
  // 5. recentCivicHighlights <= 6, clean English, zero raw IDs, pure read-only, save < 120 KB
  // =========================================================================
  {
    const s = makeFixture(200501, { day: 7, hour: 11, withForge: true });
    activateAutopilot(s, 'manual');
    awardFrontierRelic(s, 'archon_solar_lens');
    s.resources.steel = 55;
    s.resources.stone = 40;

    // Seed a real negative opinion claim so a Public Hearing case is active
    originateOpinionClaim(s, {
      originActorId: s.pawns[0].id,
      targetId: s.pawns[1].id,
      topic: 'safety',
      valence: -22,
      detail: 'Questioned perimeter watch reliability after dusk.',
    });

    // Step live runtime bridge on Day 7 -> adopts tradition, installs relic, triggers frontline dispatch
    stepLiveRuntimeBridge(s);

    const beforeSnapJson = JSON.stringify(s);
    const snap = getLiveColonyRuntimeSnapshot(s);
    const afterSnapJson = JSON.stringify(s);
    check(
      beforeSnapJson === afterSnapJson,
      'getLiveColonyRuntimeSnapshot is 100% pure read-only with traditions, hearings, relics & dispatches'
    );
    check(
      snap.recentCivicHighlights.length <= 6 && snap.recentCivicHighlights.length >= 4,
      `recentCivicHighlights stays strictly <= 6 and >= 4 (got ${snap.recentCivicHighlights.length})`
    );
    check(
      snap.recentCivicHighlights.some(
        (h) => h.startsWith('Cultural Traditions (') && h.includes('Iron Guild Oath')
      ),
      `recentCivicHighlights surfaces active Cultural Traditions cleanly (got ${JSON.stringify(snap.recentCivicHighlights)})`
    );
    check(
      snap.recentCivicHighlights.some((h) => h.startsWith('Public Hearing:')),
      `recentCivicHighlights surfaces pending Public Hearing cleanly (got ${JSON.stringify(snap.recentCivicHighlights)})`
    );
    check(
      snap.recentCivicHighlights.some(
        (h) => h.startsWith('Installed Relics (') && h.includes('Archon Solar Lens')
      ),
      `recentCivicHighlights surfaces installed Frontier Relics cleanly (got ${JSON.stringify(snap.recentCivicHighlights)})`
    );
    check(
      snap.recentCivicHighlights.some((h) => h.startsWith('Frontline Dispatch:')),
      `recentCivicHighlights surfaces latest Frontline Dispatch cleanly (got ${JSON.stringify(snap.recentCivicHighlights)})`
    );
    for (const line of snap.recentCivicHighlights) {
      check(
        isCleanEnglish(line),
        `Highlight line is clean English with zero raw IDs: "${line}"`
      );
    }

    // Roll through Day 12 Autopilot & verify compact save payload < 120 KB (Suite 138)
    for (let d = 8; d <= 12; d++) {
      s.day = d;
      s.gameTime += 120;
      stepLiveRuntimeBridge(s);
    }
    const slotKey = 'wave20_live_culture_relics_save_test';
    deleteSaveSlot(slotKey);
    const saveRes = saveGame(s, slotKey);
    deleteSaveSlot(slotKey);
    const bytes = saveRes.bytes ?? JSON.stringify(s).length;
    check(
      saveRes.ok && bytes < 120 * 1024,
      `Autopilot Day 12 save payload with live culture, hearings, relics & dispatches is strictly < 120 KB (got ${(bytes / 1024).toFixed(1)} KB)`
    );
  }

  return {
    assertions,
    detail: `Wave 20 live culture/hearings/frontline daily rollover, Archon Solar Lens (+15% day/0% night), Cryo Seed Vault (+18% cold/0% warm), Autopilot safety buffers, clean highlights <= 6 & save < 120 KB verified (${assertions} assertions)`,
  };
}
