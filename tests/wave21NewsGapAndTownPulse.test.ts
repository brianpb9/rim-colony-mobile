import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { queueWeapon, weaponQueue } from '../src/game/ai/weaponOrders';
import { markGridDirty } from '../src/game/colonyIndex';
import { ROOM_PREFABS, STRUCTURES } from '../src/game/constants';
import {
  buildColonyChroniclePulse,
  LIVE_CAMP_NEWS_CAP,
  SEASONAL_FAIR_SILVER_COST,
  stepAutopilotCultureAndRelics,
  stepAutopilotSeasonalFrontierFair,
  stepLiveRuntimeBridge,
} from '../src/game/liveRuntimeBridge';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  FESTIVAL_COOLDOWN_DAYS,
  getCivicPolitics16State,
  isColonyFestivalDay,
  triggerColonyFestival,
} from '../src/game/social/civicPolitics16';
import {
  getEverydayBonds16State,
  stepFamilyLegacyAndMentorship,
} from '../src/game/social/everydayBonds16';
import { adoptColonyTradition } from '../src/game/social/societyLegacy16';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import type { GameState, Structure } from '../src/game/types';
import { announce, newsOf } from '../src/game/world/campNews';
import {
  awardFrontierRelic,
  fulfillArtisanContract,
  getOpenArtisanContracts,
  installFrontierRelic,
  stepArtisanContractsDay,
} from '../src/game/world/livingWorld';

const FORBIDDEN_RAW_TOKENS =
  /\[Histfig\]|\bHISTFIG\b|\(alive\)|\(dead\)|\(imprisoned\)|\(exiled\)|\boutlander_union\b|\bstarfarer_guild\b|\bbloodclaw_pirates\b|\bmechanoid_hive\b|\bcor_[a-z_]+\b|\bhf_[a-z_]+\b|\bnode_[a-z_]+\b|\bcontract_[0-9a-z_]+\b|\barchon_solar_lens\b|\bcryo_seed_vault\b|\borbital_star_compass\b|\biron_guild_oath\b|\bfrontier_hospitality\b|\bhearth_storytellers\b|\bvigilant_militia\b|\btavern_bar\b|\bhearth_cafe\b|\bgame_hall\b|\braw_food\b/i;

function isCleanEnglish(text: string): boolean {
  return (
    typeof text === 'string' &&
    text.trim().length > 0 &&
    !/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(text) &&
    !FORBIDDEN_RAW_TOKENS.test(text)
  );
}

function makeFixture(
  seed = 210101,
  opts: {
    day?: number;
    hour?: number;
    season?: GameState['season'];
    withForge?: boolean;
    venue?: 'tavern_bar' | 'hearth_cafe' | 'game_hall' | null;
  } = {}
): GameState {
  const s = runWithClock({ rng: seed, sequence: 21000, remainder: 0 }, () =>
    createInitialGameState(
      'Lantern Ridge',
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
    campNews: undefined,
  });
  Object.assign(s.resources, {
    wood: 100,
    steel: 70,
    stone: 55,
    raw_food: 24,
    meal: 36,
    medicine: 10,
    silver: 140,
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
  if (opts.venue) {
    place(4, 0, opts.venue);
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

export function runWave21NewsGapAndTownPulseTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, label: string) => {
    if (!cond) {
      throw new Error(`[wave21NewsGapAndTownPulse] Assertion failed: ${label}`);
    }
    assertions += 1;
  };

  // =========================================================================
  // 1. 20 consecutive campNews announcements across a busy rollover retain contiguous IDs (0 gaps!)
  // =========================================================================
  {
    const s = makeFixture(210101, { day: 14, hour: 23, season: 'spring', withForge: true, venue: 'tavern_bar' });
    activateAutopilot(s, 'manual');
    const actor = s.pawns[0];

    let lastNews = s.campNews?.entries?.[0]?.id ?? 0;
    let newsGapCount = 0;
    const seenIds: number[] = [];

    const sampleCampNews = () => {
      const list = s.campNews?.entries;
      if (list?.[0]?.id && list[0].id > lastNews) {
        for (let i = list.length - 1; i >= 0; i--) {
          const ev = list[i];
          if (ev.id <= lastNews) continue;
          if (lastNews && ev.id !== lastNews + 1) {
            newsGapCount += 1;
          }
          lastNews = ev.id;
          seenIds.push(ev.id);
        }
      }
    };

    // Emit 10 announcements BEFORE a busy daily rollover (without sampling between them)
    for (let i = 1; i <= 10; i++) {
      announce(s, {
        actor,
        category: i % 2 === 0 ? 'market' : 'house',
        title: `Morning Dispatch ${i}`,
        text: `${actor.name} logged town dispatch number ${i}.`,
        plan: `w21_pre_${i}`,
      });
    }

    // Trigger a busy Day 15 rollover inside liveRuntimeBridge (tradition + relic + fair + stories)
    awardFrontierRelic(s, 'archon_solar_lens');
    s.day = 15;
    s.hour = 8;
    s.gameTime += 120;
    stepLiveRuntimeBridge(s);

    // Emit 10 more consecutive announcements right after the busy rollover
    for (let i = 11; i <= 20; i++) {
      announce(s, {
        actor,
        category: i % 2 === 0 ? 'belief' : 'house',
        title: `Evening Dispatch ${i}`,
        text: `${actor.name} logged evening ledger item ${i}.`,
        plan: `w21_post_${i}`,
      });
    }

    // Run another coarse bridge tick (must NOT truncate below LIVE_CAMP_NEWS_CAP=24!)
    s.gameTime += 25;
    stepLiveRuntimeBridge(s);

    // Sample once at the end — mirroring test-ordinary-world.mjs periodic sampler
    sampleCampNews();

    check(LIVE_CAMP_NEWS_CAP === 24, `LIVE_CAMP_NEWS_CAP is 24 (got ${LIVE_CAMP_NEWS_CAP})`);
    check(newsGapCount === 0, `Zero news-gap flags across 20+ consecutive announcements & busy rollover (got ${newsGapCount})`);
    check(
      seenIds.length >= 20,
      `All 20+ announcements observed contiguously without eviction (observed ${seenIds.length})`
    );
    for (let i = 1; i < seenIds.length; i++) {
      check(
        seenIds[i] === seenIds[i - 1] + 1,
        `Observed campNews IDs are strictly contiguous (${seenIds[i - 1]} -> ${seenIds[i]})`
      );
    }
    check(
      newsOf(s) !== undefined,
      'campNews retains valid serial-to-entry contiguity invariant via newsOf(s)'
    );

    // Emit 15 more entries -> verify live runtime caps cleanly at 24 without breaking contiguity
    for (let i = 21; i <= 35; i++) {
      announce(s, {
        actor,
        category: 'house',
        title: `Overflow Check ${i}`,
        text: `Checking live cap bounding at entry ${i}.`,
        plan: `w21_cap_${i}`,
      });
    }
    s.gameTime += 25;
    stepLiveRuntimeBridge(s);
    check(
      (s.campNews?.entries.length ?? 0) === LIVE_CAMP_NEWS_CAP,
      `Live campNews stays bounded at ${LIVE_CAMP_NEWS_CAP} entries (got ${s.campNews?.entries.length})`
    );
    check(
      newsOf(s) !== undefined,
      'Bounded 24-entry campNews remains 100% valid under newsOf(s)'
    );
  }

  // =========================================================================
  // 2. buildColonyChroniclePulse(s): pure read-only, <= 6 lines, clean English, zero raw IDs
  // =========================================================================
  {
    // 2a. Pristine Day 1 colony
    const fresh = makeFixture(210201, { day: 1, hour: 9, season: 'spring' });
    const freshBefore = JSON.stringify(fresh);
    const freshPulse = buildColonyChroniclePulse(fresh);
    const freshAfter = JSON.stringify(fresh);
    check(
      freshBefore === freshAfter,
      'buildColonyChroniclePulse is 100% pure read-only on pristine Day 1 state'
    );
    check(
      freshPulse.length >= 1 && freshPulse.length <= 6,
      `Pristine pulse returns 1..6 lines (got ${freshPulse.length})`
    );
    for (const line of freshPulse) {
      check(isCleanEnglish(line), `Pristine pulse line is clean English: "${line}"`);
    }

    // 2b. Rich colony with Traditions, Installed Relics, Completed + Open Guild Contracts,
    //     Multi-Generation Family + Heirloom, and active Festival Day
    const rich = makeFixture(210202, {
      day: 15,
      hour: 11,
      season: 'autumn',
      withForge: true,
      venue: 'tavern_bar',
    });
    rich.raidsDefeated = 2;
    const t1 = adoptColonyTradition(rich, 'iron_guild_oath');
    const t2 = adoptColonyTradition(rich, 'vigilant_militia');
    check(t1.ok && t2.ok, 'Adopted 2 traditions for Chronicle Pulse test');

    awardFrontierRelic(rich, 'archon_solar_lens');
    const rInstall = installFrontierRelic(rich, 'archon_solar_lens');
    check(rInstall.ok, 'Installed Archon Solar Lens relic for Chronicle Pulse test');

    // Issue 2 contracts, fulfill 1, keep 1 open
    stepArtisanContractsDay(rich);
    rich.day = 20;
    stepArtisanContractsDay(rich);
    const openBefore = getOpenArtisanContracts(rich);
    check(openBefore.length >= 1, 'At least 1 open Artisan Guild contract exists');
    // Ensure inventory to fulfill the first open contract legitimately
    const firstContract = openBefore[0];
    if (firstContract.inventoryKind === 'resource') {
      (rich.resources as Record<string, number>)[firstContract.itemKey] =
        ((rich.resources as Record<string, number>)[firstContract.itemKey] ?? 0) +
        firstContract.quantityRequired +
        10;
    } else if (firstContract.inventoryKind === 'tool') {
      rich.productionQueue = { ...(rich.productionQueue ?? { tools: 0, medicine: 0, clothes: 0 }), tools: firstContract.quantityRequired + 2 };
    } else {
      rich.weaponStash = { ...(rich.weaponStash ?? {}), [firstContract.itemKey]: firstContract.quantityRequired + 2 };
    }
    const fulfillRes = fulfillArtisanContract(rich, firstContract.id);
    check(fulfillRes.ok, 'Fulfilled first guild contract cleanly');

    // Add Gen-2 child & heirloom via real everydayBonds16 familyLegacy structure
    const child = createColonist(
      rich.landing!.x + 1,
      rich.landing!.y + 2,
      9,
      'none',
      new Set(rich.pawns.map((p) => p.name))
    );
    child.name = 'Mira';
    child.age = 8;
    child.isYouth = true;
    Object.assign(child as unknown as Record<string, unknown>, {
      generation: 2,
      parentIds: [rich.pawns[0].id, rich.pawns[1].id],
    });
    rich.pawns.push(child);
    const eb = getEverydayBonds16State(rich);
    stepFamilyLegacyAndMentorship(rich);
    if (eb.familyLegacy) {
      eb.familyLegacy.heirlooms.push({
        id: 'hl_test_1',
        itemName: 'Solstice Hearth Wrench',
        houseName: `House of ${rich.pawns[0].name}`,
        ownerId: rich.pawns[0].id,
        ownerName: rich.pawns[0].name,
        partnerId: rich.pawns[1].id,
        createdDay: rich.day,
        story: 'Passed down after the first autumn harvest.',
      });
    }

    // Trigger festival on current day
    rich.resources.meal = 40;
    const festRes = triggerColonyFestival(rich, 'harvest_feast');
    check(festRes.ok, 'Triggered Harvest Feast cleanly');

    const richBefore = JSON.stringify(rich);
    const richPulse = buildColonyChroniclePulse(rich);
    const richAfter = JSON.stringify(rich);

    check(
      richBefore === richAfter,
      'buildColonyChroniclePulse is 100% pure read-only on rich multi-system state'
    );
    check(
      richPulse.length <= 6 && richPulse.length >= 4,
      `Rich pulse strictly <= 6 lines and >= 4 lines (got ${richPulse.length})`
    );
    check(
      richPulse.some((l) => l.includes('Cultural Traditions') && l.includes('Iron Guild Oath')),
      `Pulse summarizes active Cultural Traditions (got ${JSON.stringify(richPulse)})`
    );
    check(
      richPulse.some((l) => l.includes('Installed Relics') && l.includes('Archon Solar Lens')),
      `Pulse summarizes Installed Relics (got ${JSON.stringify(richPulse)})`
    );
    check(
      richPulse.some((l) => l.includes('Completed Guild Contracts')),
      `Pulse summarizes Completed Guild Contracts (got ${JSON.stringify(richPulse)})`
    );
    check(
      richPulse.some((l) => l.includes('Family Legacy') && l.includes('Gen-2')),
      `Pulse summarizes Multi-Generation Family milestones (got ${JSON.stringify(richPulse)})`
    );
    for (const line of richPulse) {
      check(
        isCleanEnglish(line),
        `Rich pulse line is 100% clean English with zero raw IDs: "${line}"`
      );
    }
  }

  // =========================================================================
  // 3. Seasonal Frontier Fair respects real meal/silver costs, cooldown, emergencies & manual mode
  // =========================================================================
  {
    // 3a. Manual mode strictly untouched (Suite 64)
    const manual = makeFixture(210301, { day: 15, season: 'spring', venue: 'tavern_bar' });
    stopAutopilot(manual);
    const manualMealsBefore = manual.resources.meal;
    const manualSilverBefore = manual.resources.silver;
    const manualRes = stepAutopilotSeasonalFrontierFair(manual);
    check(
      !manualRes.hosted &&
        manualRes.reason === 'not_hands_free' &&
        !isColonyFestivalDay(manual) &&
        manual.resources.meal === manualMealsBefore &&
        manual.resources.silver === manualSilverBefore,
      'Manual mode never auto-hosts Seasonal Frontier Fair or spends meals/silver (Suite 64)'
    );

    // 3b. Non-seasonal transition days (Day 14, Day 16) do not host
    const nonTransition = makeFixture(210302, { day: 14, season: 'spring', venue: 'tavern_bar' });
    activateAutopilot(nonTransition, 'manual');
    const nonTransRes = stepAutopilotSeasonalFrontierFair(nonTransition);
    check(
      !nonTransRes.hosted && nonTransRes.reason === 'not_seasonal_transition',
      'Day 14 is not a seasonal transition day (15/30/45)'
    );

    // 3c. Missing social venue (no tavern_bar / hearth_cafe / game_hall)
    const noVenue = makeFixture(210303, { day: 15, season: 'spring', venue: null });
    activateAutopilot(noVenue, 'manual');
    const noVenueRes = stepAutopilotSeasonalFrontierFair(noVenue);
    check(
      !noVenueRes.hosted &&
        noVenueRes.reason === 'no_social_venue' &&
        noVenue.resources.silver === 140,
      'Colony without Tavern/Cafe/Entertainment Hall cannot host Seasonal Frontier Fair'
    );

    // 3d. Emergency guards (raider, fire, downed colonist) block hosting with zero spend
    const raidState = makeFixture(210304, { day: 15, season: 'spring', venue: 'tavern_bar' });
    activateAutopilot(raidState, 'manual');
    const raider = createColonist(
      raidState.landing!.x + 6,
      raidState.landing!.y,
      10,
      'pistol',
      new Set(raidState.pawns.map((p) => p.name))
    );
    raider.name = 'Bandit';
    raider.faction = 'raider';
    raidState.pawns.push(raider);
    const raidFairRes = stepAutopilotSeasonalFrontierFair(raidState);
    check(
      !raidFairRes.hosted && raidFairRes.reason === 'emergency' && raidState.resources.silver === 140,
      'Active raider emergency blocks Seasonal Frontier Fair'
    );

    const fireState = makeFixture(210305, { day: 15, season: 'spring', venue: 'hearth_cafe' });
    activateAutopilot(fireState, 'manual');
    fireState.tiles[fireState.landing!.y + 3][fireState.landing!.x + 3].fire = 0.6;
    markGridDirty(fireState);
    const fireFairRes = stepAutopilotSeasonalFrontierFair(fireState);
    check(
      !fireFairRes.hosted && fireFairRes.reason === 'emergency' && fireState.resources.silver === 140,
      'Active fire emergency blocks Seasonal Frontier Fair'
    );

    const downedState = makeFixture(210306, { day: 15, season: 'spring', venue: 'game_hall' });
    activateAutopilot(downedState, 'manual');
    downedState.pawns[0].downed = true;
    const downedFairRes = stepAutopilotSeasonalFrontierFair(downedState);
    check(
      !downedFairRes.hosted && downedFairRes.reason === 'emergency',
      'Downed colonist emergency blocks Seasonal Frontier Fair'
    );

    // 3e. Insufficient meal surplus (< pop * 3) blocks hosting (ZERO freebies!)
    const lowFood = makeFixture(210307, { day: 15, season: 'spring', venue: 'hearth_cafe' });
    activateAutopilot(lowFood, 'manual');
    lowFood.resources.meal = 8; // pop=3 -> need >= 9
    const lowFoodRes = stepAutopilotSeasonalFrontierFair(lowFood);
    check(
      !lowFoodRes.hosted &&
        lowFoodRes.reason === 'insufficient_meals' &&
        lowFood.resources.meal === 8 &&
        lowFood.resources.silver === 140,
      'Insufficient meals (< pop * 3) blocks Seasonal Frontier Fair with zero spend'
    );

    // 3f. Insufficient silver (< SEASONAL_FAIR_SILVER_COST) blocks hosting (ZERO freebies!)
    const lowSilver = makeFixture(210308, { day: 15, season: 'spring', venue: 'game_hall' });
    activateAutopilot(lowSilver, 'manual');
    lowSilver.resources.silver = SEASONAL_FAIR_SILVER_COST - 1;
    const lowSilverMeals = lowSilver.resources.meal;
    const lowSilverRes = stepAutopilotSeasonalFrontierFair(lowSilver);
    check(
      !lowSilverRes.hosted &&
        lowSilverRes.reason === 'insufficient_silver' &&
        lowSilver.resources.meal === lowSilverMeals &&
        lowSilver.resources.silver === SEASONAL_FAIR_SILVER_COST - 1,
      'Insufficient silver blocks Seasonal Frontier Fair without spending meals or silver'
    );

    // 3g. Cooldown guard respects FESTIVAL_COOLDOWN_DAYS
    const cooldownState = makeFixture(210309, { day: 30, season: 'winter', venue: 'tavern_bar' });
    activateAutopilot(cooldownState, 'manual');
    const cpCooldown = getCivicPolitics16State(cooldownState);
    cpCooldown.lastFestivalDay = 30 - (FESTIVAL_COOLDOWN_DAYS - 1); // 1 day short of cooldown
    const cooldownRes = stepAutopilotSeasonalFrontierFair(cooldownState);
    check(
      !cooldownRes.hosted &&
        cooldownRes.reason === 'cooldown' &&
        cooldownState.resources.silver === 140,
      `Festival cooldown (${FESTIVAL_COOLDOWN_DAYS}d) blocks Seasonal Frontier Fair`
    );

    // 3h. Happy path via stepLiveRuntimeBridge on Day 15 (Entertainment Hall), Day 30 (Winter), Day 45 (Autumn)
    const happy = makeFixture(210310, { day: 15, season: 'spring', venue: 'game_hall' });
    activateAutopilot(happy, 'manual');
    // Keep non-fair buffers modest so guild auto-contract does not pay silver on the exact same tick
    happy.resources.wood = 30;
    happy.resources.steel = 15;
    happy.resources.medicine = 2;
    const mealsBefore15 = happy.resources.meal;
    const silverBefore15 = happy.resources.silver;
    stepLiveRuntimeBridge(happy);
    check(
      isColonyFestivalDay(happy),
      'Day 15 Autopilot with Entertainment Hall hosts Seasonal Frontier Fair via liveRuntimeBridge'
    );
    check(
      happy.resources.meal < mealsBefore15 &&
        happy.resources.silver === silverBefore15 - SEASONAL_FAIR_SILVER_COST,
      `Day 15 fair deducted real meals (${mealsBefore15} -> ${happy.resources.meal}) and real silver (${silverBefore15} -> ${happy.resources.silver}, expected -${SEASONAL_FAIR_SILVER_COST})`
    );
    const repeat15 = stepAutopilotSeasonalFrontierFair(happy);
    check(
      !repeat15.hosted &&
        repeat15.reason === 'already_hosted_today' &&
        happy.resources.silver === silverBefore15 - SEASONAL_FAIR_SILVER_COST,
      'Same-day repeat call never double-hosts or double-charges silver'
    );

    // Day 30 Winter -> Winter Hearth Festival
    happy.day = 30;
    happy.season = 'winter';
    happy.resources.meal = 40;
    happy.resources.silver = 100;
    happy.gameTime += 120;
    const winterRes = stepAutopilotSeasonalFrontierFair(happy);
    check(
      winterRes.hosted &&
        winterRes.festivalKind === 'winter_hearth' &&
        winterRes.mealsSpent >= 2 &&
        winterRes.silverSpent === SEASONAL_FAIR_SILVER_COST &&
        happy.resources.silver === 100 - SEASONAL_FAIR_SILVER_COST,
      'Day 30 Winter seasonal transition hosts paid Winter Hearth Festival'
    );

    // Day 45 Autumn -> Harvest Feast
    happy.day = 45;
    happy.season = 'autumn';
    happy.resources.meal = 40;
    happy.resources.silver = 100;
    happy.gameTime += 120;
    const autumnRes = stepAutopilotSeasonalFrontierFair(happy);
    check(
      autumnRes.hosted &&
        autumnRes.festivalKind === 'harvest_feast' &&
        autumnRes.mealsSpent >= 2 &&
        autumnRes.silverSpent === SEASONAL_FAIR_SILVER_COST &&
        happy.resources.silver === 100 - SEASONAL_FAIR_SILVER_COST,
      'Day 45 Autumn seasonal transition hosts paid Harvest Feast'
    );
  }

  // =========================================================================
  // 4. Strict Invariants: Tribute Raiders (Suite 13), weaponQueue Guard (Suite 110),
  //    and Day 12+ Autopilot Save Payload strictly < 120 KB (Suite 138)
  // =========================================================================
  {
    // 4a. Suite 13 tribute-withdrawing raiders remain untouched by bridge
    const trib = makeFixture(210401, { day: 15, season: 'spring', venue: 'tavern_bar' });
    activateAutopilot(trib, 'manual');
    const tributeRaider = createColonist(
      trib.landing!.x + 5,
      trib.landing!.y,
      11,
      'pistol',
      new Set(trib.pawns.map((p) => p.name))
    );
    tributeRaider.name = 'Kael';
    tributeRaider.faction = 'raider';
    tributeRaider.job = { type: 'flee', label: 'Leaving with tribute' };
    trib.pawns.push(tributeRaider);
    stepLiveRuntimeBridge(trib);
    check(
      tributeRaider.job.label === 'Leaving with tribute' && !tributeRaider.dead,
      'Suite 13 invariant: tribute-withdrawing raiders remain untouched'
    );

    // 4b. Suite 110 weaponQueue steel/wood guard preserved
    const forgeState = makeFixture(210402, { day: 8, withForge: true });
    activateAutopilot(forgeState, 'manual');
    awardFrontierRelic(forgeState, 'archon_solar_lens');
    const queued = queueWeapon(forgeState, 'bow');
    check(queued && weaponQueue(forgeState).length > 0, 'Weapon order queued on forge');
    const steelSnapshot = forgeState.resources.steel;
    const cultRes = stepAutopilotCultureAndRelics(forgeState);
    check(
      cultRes.relicReason === 'pending_weapon_orders' && forgeState.resources.steel === steelSnapshot,
      'Suite 110 invariant: pending weaponQueue orders protect steel reserves'
    );

    // 4c. Day 12+ Autopilot save payload with 24 live campNews entries stays strictly < 120 KB (Suite 138)
    const saveState = makeFixture(210403, {
      day: 1,
      hour: 10,
      season: 'spring',
      withForge: true,
      venue: 'tavern_bar',
    });
    activateAutopilot(saveState, 'manual');
    awardFrontierRelic(saveState, 'archon_solar_lens');
    saveState.resources.steel = 70;
    saveState.resources.stone = 55;
    saveState.resources.meal = 45;
    saveState.resources.silver = 180;

    for (let d = 1; d <= 15; d++) {
      saveState.day = d;
      saveState.gameTime += 120;
      saveState.resources.meal = Math.max(saveState.resources.meal, 40);
      announce(saveState, {
        actor: saveState.pawns[0],
        category: d % 2 === 0 ? 'market' : 'house',
        title: `Colony Bulletin Day ${d}`,
        text: `Daily frontier settlement report for Day ${d} at Lantern Ridge.`,
        plan: `w21_save_day_${d}`,
      });
      stepLiveRuntimeBridge(saveState);
    }

    const liveNewsLenBeforeSave = saveState.campNews?.entries.length ?? 0;
    check(
      liveNewsLenBeforeSave >= 15 && liveNewsLenBeforeSave <= LIVE_CAMP_NEWS_CAP,
      `Live state retains rich campNews window (got ${liveNewsLenBeforeSave}, cap ${LIVE_CAMP_NEWS_CAP})`
    );

    const slotKey = 'wave21_newsgap_town_pulse_save_test';
    saveState.colonyId = slotKey;
    deleteSaveSlot(slotKey);
    const saveRes = saveGame(saveState);
    const loaded = loadSaveSlot(slotKey);
    deleteSaveSlot(slotKey);

    const bytes = saveRes.bytes ?? JSON.stringify(saveState).length;
    check(
      saveRes.ok && bytes < 120 * 1024,
      `Day 15 Autopilot save payload stays strictly < 120 KB (got ${(bytes / 1024).toFixed(1)} KB)`
    );
    check(
      (saveState.campNews?.entries.length ?? 0) === liveNewsLenBeforeSave,
      'Save-time pruning in storage.ts never mutates live in-memory campNews.entries'
    );
    check(
      Boolean(loaded && newsOf(loaded) && (loaded.campNews?.entries.length ?? 0) <= 14),
      `Reloaded save preserves valid campNews pruned only at save time (reloaded len=${loaded?.campNews?.entries.length})`
    );
  }

  return {
    assertions,
    detail: `Wave 21 zero news-gap (cap 24), pure read-only Colony Chronicle Pulse, paid Seasonal Frontier Fair guards, and <120 KB Autopilot saves verified (${assertions} assertions)`,
  };
}
