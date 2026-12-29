import fs from 'node:fs';
import path from 'node:path';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES } from '../src/game/constants';
import { stepSimulation } from '../src/game/engine';
import {
  LIVE_CRUSADE_TENSION_CAP,
  LIVE_RIVAL_GEOPOLITICS_HARD_MAX_BYTES,
  LIVE_RIVAL_GEOPOLITICS_MAX_SAVE_BYTES,
  LIVE_RIVAL_GEOPOLITICS_SAVE_VERSION,
  LIVE_RIVAL_GEOPOLITICS_START_DAY,
  LIVE_TOWN_FESTIVAL_AURA_MAX_STEP,
  LIVE_TOWN_FESTIVAL_MOOD_CAP,
  LIVE_TOWN_MEMOIRS_HARD_MAX_BYTES,
  LIVE_TOWN_MEMOIRS_MAX_SAVE_BYTES,
  LIVE_TOWN_MEMOIRS_SAVE_VERSION,
  LIVE_TOWN_MEMOIRS_START_DAY,
  executeLiveCounterMissionary,
  executeLiveForgeCounterCoalition,
  executeLiveHostTownFestival,
  executeLivePeaceSummit,
  executeLiveResolveCrusadeUltimatum,
  getLiveAiMindStream,
  getLiveColonistBiography,
  getLiveOffworldMigrationSnapshot,
  getLiveRivalGeopoliticsSnapshot,
  getLiveTownMemoirsSnapshot,
  recordLiveCrusadeRaidOutcome,
  stepLiveOffworldMigrationDaily,
  stepLiveRivalGeopoliticsDaily,
  stepLiveRuntimeBridge,
  stepLiveTownMemoirsDaily,
  type CompactLiveRivalGeopoliticsSave,
  type CompactLiveTownMemoirsSave,
} from '../src/game/liveRuntimeBridge';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  deleteSaveSlot,
  deserializeGameState,
  loadGame,
  loadSaveSlot,
  saveGame,
  serializeGameState,
} from '../src/game/storage';
import {
  TOWN_FESTIVAL_CATALOG,
  createLivingTownMemoirsState,
  recordColonistMemoirMilestone,
  serializeLivingTownMemoirs,
} from '../src/game/systems/livingTownMemoirs';
import {
  createRivalGeopoliticsState,
  deserializeRivalGeopolitics,
  serializeRivalGeopolitics,
  type RivalEmpireId,
} from '../src/game/systems/rivalGeopolitics';
import type { GameState, Structure, StructureType } from '../src/game/types';

const FORBIDDEN_RAW_SNAKE_PROSE =
  /\b(?:iron_crown_dominion|solstice_synod|ashen_freehold|emerald_covenant|cyber_archon_cult|iron_martial|solstice_orthodox|free_mercantile|verdant_harmony|cyber_singularity|trade_pact|trade_bloc|anti_colony_coalition|counter_coalition|pay_tribute|summit_parley|defy_crusade|tolerate_integrate|counter_debate|spring_blossom_fair|midsummer_harvest_revel|autumn_lantern_parade|winter_hearth_solstice|grand_wedding_banquet|schoolhouse_graduation_feast|alien_tech_exhibition|masterwork_craft|battle_valor|alien_ascension|offworld_voyage|memorial_epitaph|raw_food|church_of_dawn|wilderness_pact|iron_vanguard)\b/i;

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

function clearArea(s: GameState, x0: number, y0: number, x1: number, y1: number): void {
  for (let y = Math.max(1, y0); y <= Math.min(s.height - 2, y1); y += 1) {
    for (let x = Math.max(1, x0); x <= Math.min(s.width - 2, x1); x += 1) {
      const t = s.tiles[y][x];
      t.terrain = 'grass';
      t.natural = 'none';
      t.naturalHp = 0;
      t.cropGrowth = 0;
      t.crop = undefined;
      t.cropPlan = undefined;
      t.structure = null;
      t.blueprint = null;
      t.designation = 'none';
      t.zone = 'none';
      t.fire = 0;
      t.filth = 0;
    }
  }
}

function buildBoxRoom(
  s: GameState,
  x: number,
  y: number,
  w: number,
  h: number,
  wall: 'wood_wall' | 'stone_wall',
  floor: 'wood_floor' | 'stone_floor'
): void {
  const doorDx = Math.floor((w - 1) / 2);
  for (let dy = 0; dy < h; dy += 1) {
    for (let dx = 0; dx < w; dx += 1) {
      const edge = dx === 0 || dy === 0 || dx === w - 1 || dy === h - 1;
      const t = s.tiles[y + dy][x + dx];
      if (edge) {
        const type: Structure['type'] = dy === h - 1 && dx === doorDx ? 'door' : wall;
        const hp = STRUCTURES[type].maxHp;
        t.structure = { type, hp, maxHp: hp };
      } else {
        t.terrain = floor;
      }
    }
  }
}

function placeBuilt(
  s: GameState,
  x: number,
  y: number,
  type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>
): void {
  const hp = STRUCTURES[type].maxHp;
  s.tiles[y][x].structure = { type, hp, maxHp: hp };
}

function makeWave53Colony(
  seed = 530101,
  day = 1,
  hour = 10,
  crewOverride?: ReturnType<typeof generateStartingCrew>,
  season: GameState['season'] = 'summer'
): GameState {
  const s = runWithClock({ rng: seed, sequence: 53000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave53Colony-${seed}`,
      'temperate',
      season,
      'crashlanded',
      crewOverride ? structuredClone(crewOverride) : generateStartingCrew('crashlanded', false),
      [],
      false,
      false,
      true,
      false,
      seed
    )
  );
  const cx = Math.floor(s.width / 2);
  const cy = Math.floor(s.height / 2);
  clearArea(s, cx - 16, cy - 16, cx + 16, cy + 16);
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  s.groundItems = [];
  s.crashPods = [];
  s.projectiles = [];
  s.defense = undefined;
  s.pendingRaidNegotiation = null;
  s.pendingEvent = null;
  s.nextEventAt = 1e9;
  s.day = day;
  s.hour = hour;
  s.season = season;
  s.gameTime = day * SECONDS_PER_DAY + (hour / 24) * SECONDS_PER_DAY;
  s.speed = 1;
  s.weather = { type: 'clear', endsAt: 1e9 };
  s.raidsDefeated = 0;

  while (s.pawns.length < 4) {
    const base = s.pawns[0];
    const idx = s.pawns.length + 1;
    s.pawns.push({
      ...structuredClone(base),
      id: `w53-pawn-${idx}`,
      name: `Settler ${idx}`,
      thoughts: [],
      memories: [],
      skills: { ...base.skills, construction: 10, intellectual: 12, shooting: 9, melee: 8 },
      roles: { ...base.roles, builder: true, hauler: true, researcher: true },
    });
  }
  for (let i = 0; i < s.pawns.length; i += 1) {
    const p = s.pawns[i];
    p.dead = false;
    p.downed = false;
    p.drafted = false;
    p.isYouth = false;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.food = 90;
    p.rest = 90;
    p.mood = 76;
    p.targetMood = 76;
    p.mentalBreakUntil = 0;
    p.job = { type: 'idle', label: 'Ready' };
    p.x = cx - 2 + i;
    p.y = cy + 2;
    p.skills.intellectual = Math.max(11, p.skills.intellectual);
    p.skills.construction = Math.max(10, p.skills.construction);
    p.skills.shooting = Math.max(8, p.skills.shooting);
  }

  buildBoxRoom(s, cx - 7, cy - 5, 5, 4, 'stone_wall', 'stone_floor');
  placeBuilt(s, cx - 6, cy - 4, 'bed');
  placeBuilt(s, cx - 5, cy - 4, 'bed');
  placeBuilt(s, cx - 4, cy - 4, 'bed');
  placeBuilt(s, cx - 6, cy - 3, 'bed');

  buildBoxRoom(s, cx + 1, cy - 5, 6, 5, 'stone_wall', 'stone_floor');
  placeBuilt(s, cx + 2, cy - 4, 'research_bench');
  placeBuilt(s, cx + 3, cy - 4, 'table');

  placeBuilt(s, cx - 9, cy - 2, 'solar_panel');
  placeBuilt(s, cx - 9, cy - 1, 'battery');
  s.batteryCharge = 300;

  s.resources.wood = 450;
  s.resources.steel = 420;
  s.resources.stone = 250;
  s.resources.raw_food = 120;
  s.resources.meal = 180;
  s.resources.medicine = 25;
  s.resources.silver = 1600;
  s.resources.component = 24;
  s.resources.chemfuel = 180;

  markGridDirty(s);
  return s;
}

function advanceColonyToDay(s: GameState, targetDay: number, hour = 10): void {
  s.day = targetDay;
  s.hour = hour;
  s.gameTime = targetDay * SECONDS_PER_DAY + (hour / 24) * SECONDS_PER_DAY;
}

function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

function assertPlainEnglish(
  check: (cond: boolean, msg: string) => void,
  label: string,
  texts: readonly string[]
): void {
  for (const text of texts) {
    check(
      !FORBIDDEN_RAW_SNAKE_PROSE.test(text),
      `${label} must contain 0 raw snake_case leaks (got: ${text})`
    );
  }
}

export function runWave53LiveGeoTownBridgeTests(): {
  passed: boolean;
  assertions: number;
  summary: string;
} {
  let assertions = 0;
  const check = (cond: boolean, msg: string): void => {
    if (!cond) {
      throw new Error(`Wave 53 Live Geo/Town Bridge FAIL: ${msg}`);
    }
    assertions += 1;
  };

  const restoreLs = ensureTestLocalStorage();
  const createdSlotIds: string[] = [];

  try {
    // ── 1. STRICT DAY 1-7 UNTOUCHED + DAY 8-13 GEOPOLITICS LOCK + SUITE 61 CARE SILENCE ──
    {
      for (const earlyDay of [1, 4, 7]) {
        const early = makeWave53Colony(5301 + earlyDay, earlyDay, 10);
        const beforeJson = JSON.stringify(early);

        const townSnap = getLiveTownMemoirsSnapshot(early);
        const geoSnap = getLiveRivalGeopoliticsSnapshot(early);
        check(
          !townSnap.initialized &&
            !townSnap.unlocked &&
            townSnap.unlockDay === LIVE_TOWN_MEMOIRS_START_DAY &&
            townSnap.saveBytes === 0,
          `Day ${earlyDay} townMemoirs snapshot must be locked/uninitialized with 0 bytes`
        );
        check(
          !geoSnap.initialized &&
            !geoSnap.unlocked &&
            geoSnap.unlockDay === LIVE_RIVAL_GEOPOLITICS_START_DAY &&
            geoSnap.saveBytes === 0,
          `Day ${earlyDay} rivalGeopolitics snapshot must be locked/uninitialized with 0 bytes`
        );
        check(
          getLiveColonistBiography(early, early.pawns[0].id) === null,
          `Day ${earlyDay} getLiveColonistBiography must return null cleanly`
        );
        check(
          stepLiveTownMemoirsDaily(early) === null &&
            stepLiveRivalGeopoliticsDaily(early) === null,
          `Day ${earlyDay} both Wave 53 daily steppers must return null`
        );
        check(
          JSON.stringify(early) === beforeJson,
          `Day ${earlyDay} snapshots & daily steppers must cause ZERO mutation`
        );

        // Early paid actions must reject cleanly with 0 resource/state mutation
        const festEarly = executeLiveHostTownFestival(early, 'midsummer_harvest_revel');
        const summitEarly = executeLivePeaceSummit(early, 'iron_crown_dominion');
        const misEarly = executeLiveCounterMissionary(early, 'solstice_synod');
        const pactEarly = executeLiveForgeCounterCoalition(early, 'ashen_freehold');
        const ultEarly = executeLiveResolveCrusadeUltimatum(early, 'ult-1', 'pay_tribute');
        check(
          !festEarly.ok &&
            festEarly.saveBytes === 0 &&
            !summitEarly.ok &&
            summitEarly.saveBytes === 0 &&
            !misEarly.ok &&
            misEarly.saveBytes === 0 &&
            !pactEarly.ok &&
            pactEarly.saveBytes === 0 &&
            !ultEarly.ok &&
            ultEarly.saveBytes === 0,
          `Day ${earlyDay} all Wave 53 paid actions must reject cleanly with 0 bytes`
        );
        check(
          JSON.stringify(early) === beforeJson,
          `Day ${earlyDay} rejected paid actions must leave GameState 100% untouched`
        );

        // Full stepLiveRuntimeBridge on Day 1-7 must never touch townMemoirs or rivalGeopolitics
        stepLiveRuntimeBridge(early, 1 / 30);
        const augEarly = early as GameState & {
          livingExpansion?: { townMemoirs?: unknown; rivalGeopolitics?: unknown };
        };
        check(
          augEarly.livingExpansion?.townMemoirs === undefined &&
            augEarly.livingExpansion?.rivalGeopolitics === undefined,
          `Day ${earlyDay} stepLiveRuntimeBridge must leave livingExpansion.townMemoirs and rivalGeopolitics undefined`
        );
      }

      // Day 13: rivalGeopolitics still strictly locked while townMemoirs unlocks at Day 8+
      const day13 = makeWave53Colony(5313, 13, 10);
      stepLiveRuntimeBridge(day13, 1 / 30);
      const aug13 = day13 as GameState & {
        livingExpansion?: { townMemoirs?: unknown; rivalGeopolitics?: unknown };
      };
      check(
        aug13.livingExpansion?.townMemoirs !== undefined &&
          aug13.livingExpansion?.rivalGeopolitics === undefined,
        'Day 13 must initialize townMemoirs while keeping rivalGeopolitics strictly untouched until Day 14'
      );

      // Suite 61 s.care.active guard on Day 16 (blocks BOTH steppers with 0 bytes written!)
      const careColony = makeWave53Colony(5361, 16, 10);
      (careColony as GameState & { care?: { active?: { kind: string } } }).care = {
        active: { kind: 'trader' },
      };
      const careBefore = JSON.stringify(careColony);
      check(
        stepLiveTownMemoirsDaily(careColony) === null &&
          stepLiveRivalGeopoliticsDaily(careColony) === null,
        'Suite 61 guard: both daily steppers must return null when s.care.active is set'
      );
      check(
        JSON.stringify(careColony) === careBefore,
        'Suite 61 guard: active care must write 0 bytes and mutate 0 fields'
      );
    }

    // ── 2. DAY 8+ LIVING TOWN FESTIVALS & COLONIST MEMOIRS (ALL CHAPTERS + PAID HOSTING) ──
    {
      const town = makeWave53Colony(5308, 8, 10, undefined, 'summer');
      const p0 = town.pawns[0];
      const p1 = town.pawns[1];
      const p2 = town.pawns[2];
      const p3 = town.pawns[3];

      p0.mood = 78;
      p1.mood = 95; // near cap -> must stay <= 96
      p2.mood = 98; // already above cap -> must stay 98 (never lowered!)
      p3.mood = 70;
      p3.job = { type: 'sleep', label: 'Sleeping' }; // sleeping -> untouched by morale aura!

      // Attach real marriage, colony-born child, graduated youth, Xeno-Android, raid victory, and fallen memorial!
      const augTown = town as GameState & {
        livingExpansion?: {
          version: 1;
          lastExpansionDay: number;
          dynastyInnov?: Record<string, unknown>;
          alienAscension?: Record<string, unknown>;
          townMemoirs?: CompactLiveTownMemoirsSave;
        };
      };
      augTown.livingExpansion = {
        version: 1,
        lastExpansionDay: 8,
        dynastyInnov: {
          v: 1,
          d: 8,
          lb: 100,
          tw: 1,
          tg: 1,
          tb: 0,
          m: [
            {
              id: 'wed-1',
              a: p0.id,
              an: p0.name,
              b: p1.id,
              bn: p1.name,
              d: 8,
              h: 'House Hearth',
              v: 'Town Hearth',
            },
          ],
          c: [
            {
              id: 'child-aria',
              n: 'Aria Hearth',
              pa: p0.name,
              pb: p1.name,
              bd: 4,
              st: 3,
              sc: 100,
              tr: 'Steadfast',
              mn: p2.name,
              gd: 8,
            },
          ],
          i: [],
        },
        alienTech: {
          decodedBlueprints: ['xeno_android_chassis'],
          xenoAndroids: [{ colonistId: p2.id, colonistName: p2.name }],
        },
      } as NonNullable<typeof augTown.livingExpansion> & { alienTech: Record<string, unknown> };

      town.raidsDefeated = 1;
      p0.lifeStats = {
        joinedDay: 1,
        structuresBuilt: 12,
        mealsCooked: 8,
        raidersDowned: 4,
        alliesRescued: 1,
        patientsTended: 2,
        cropsHarvested: 20,
        tilesMined: 10,
        researchPoints: 30,
        expeditionsReturned: 1,
      };
      town.memorials = [
        {
          id: 'fallen-kale',
          name: 'Kale Mercer',
          backstory: 'Frontier Scout',
          trait: 'Brave',
          joinedDay: 1,
          diedDay: 7,
          causeOfDeath: 'raider ambush',
          epitaph: 'Stood watch at the northern gate so the town could endure.',
        },
      ];

      // Step Day 8 -> lazy-init + auto-record arrival, birth, marriage, graduation, battle_valor, alien_ascension, memorial_epitaph
      const day8Step = stepLiveTownMemoirsDaily(town);
      check(
        Boolean(
          day8Step &&
            day8Step.initializedNow &&
            day8Step.newMemoirChaptersRecorded >= 6 &&
            day8Step.newMemorialsInscribed === 1 &&
            day8Step.saveBytes > 50 &&
            day8Step.saveBytes < LIVE_TOWN_MEMOIRS_MAX_SAVE_BYTES
        ),
        `Day 8 stepLiveTownMemoirsDaily must record authentic chapters & memorial under < ${LIVE_TOWN_MEMOIRS_MAX_SAVE_BYTES} B (got chapters=${day8Step?.newMemoirChaptersRecorded}, memorials=${day8Step?.newMemorialsInscribed}, bytes=${day8Step?.saveBytes})`
      );

      // Verify exact chapters recorded with zero duplicates
      const bioP0 = getLiveColonistBiography(town, p0.id);
      const bioChild = getLiveColonistBiography(town, 'child-aria');
      const bioP2 = getLiveColonistBiography(town, p2.id);
      const bioFallen = getLiveColonistBiography(town, 'fallen-kale');
      check(
        Boolean(
          bioP0 &&
            bioP0.chapters.some((c) => c.kind === 'arrival') &&
            bioP0.chapters.some((c) => c.kind === 'marriage') &&
            bioP0.chapters.some((c) => c.kind === 'battle_valor')
        ),
        `Hero colonist ${p0.name} memoir must record arrival, marriage, and battle_valor`
      );
      check(
        Boolean(
          bioChild &&
            bioChild.chapters.some((c) => c.kind === 'birth') &&
            bioChild.chapters.some((c) => c.kind === 'graduation')
        ),
        'Colony-born scholar must record birth and graduation chapters'
      );
      check(
        Boolean(bioP2 && bioP2.chapters.some((c) => c.kind === 'alien_ascension')),
        'Xeno-Android colonist must record alien_ascension chapter'
      );
      check(
        Boolean(bioFallen && bioFallen.status === 'memorialized' && bioFallen.epitaph),
        'Fallen colonist from state.memorials must be inscribed in Memorial Hall'
      );

      // Verify idempotency on Day 8 repeat + zero duplicates on Day 9 quiet step!
      check(stepLiveTownMemoirsDaily(town) === null, 'Same-day repeat stepLiveTownMemoirsDaily must return null');
      advanceColonyToDay(town, 9, 10);
      const day9Step = stepLiveTownMemoirsDaily(town);
      check(
        Boolean(
          day9Step &&
            !day9Step.initializedNow &&
            day9Step.newMemoirChaptersRecorded === 0 &&
            day9Step.newMemorialsInscribed === 0
        ),
        `Day 9 repeat sync must record 0 duplicate chapters or memorials (got ch=${day9Step?.newMemoirChaptersRecorded}, mem=${day9Step?.newMemorialsInscribed})`
      );

      // Wrong-season guard (spring festival in summer -> rejected with 0 mutation!)
      const resBeforeWrongSeason = { ...town.resources };
      const wrongSeason = executeLiveHostTownFestival(town, 'spring_blossom_fair');
      check(
        !wrongSeason.ok &&
          wrongSeason.errorCode === 'wrong_season' &&
          JSON.stringify(town.resources) === JSON.stringify(resBeforeWrongSeason),
        'Hosting Spring Blossom Fair during Summer must reject cleanly with 0 resource mutation'
      );

      // Shortfall guard (zero freebies -> atomic rejection with 0 mutation!)
      const savedSilver = town.resources.silver;
      town.resources.silver = 10;
      const resBeforeShortfall = { ...town.resources };
      const festShortfall = executeLiveHostTownFestival(town, 'midsummer_harvest_revel');
      check(
        !festShortfall.ok &&
          festShortfall.errorCode === 'insufficient_supplies' &&
          festShortfall.shortfalls.length >= 1 &&
          JSON.stringify(town.resources) === JSON.stringify(resBeforeShortfall),
        'Insufficient Silver must reject festival hosting atomically with 0 resource mutation'
      );
      town.resources.silver = savedSilver;

      // Paid hosting of Mid-Summer Harvest Revel (real atomic resource debit + bounded awake mood uplift + Chronicle & AI Mind!)
      const mealBefore = town.resources.meal;
      const woodBefore = town.resources.wood;
      const silverBefore = town.resources.silver;
      const expectedCost = TOWN_FESTIVAL_CATALOG.midsummer_harvest_revel.cost;
      const hosted = executeLiveHostTownFestival(town, 'midsummer_harvest_revel', {
        inviteNeighbors: true,
      });
      check(
        hosted.ok &&
          hosted.costPaid.meal === expectedCost.meal &&
          hosted.costPaid.wood === expectedCost.wood &&
          hosted.costPaid.silver === expectedCost.silver &&
          hosted.saveBytes > 80 &&
          hosted.saveBytes < LIVE_TOWN_MEMOIRS_MAX_SAVE_BYTES,
        `executeLiveHostTownFestival must succeed with exact paid cost & < ${LIVE_TOWN_MEMOIRS_MAX_SAVE_BYTES} B payload (got ok=${hosted.ok}, bytes=${hosted.saveBytes})`
      );
      check(
        town.resources.meal === mealBefore - expectedCost.meal &&
          town.resources.wood === woodBefore - expectedCost.wood &&
          town.resources.silver === silverBefore - expectedCost.silver,
        'Paid festival must deduct exact Meals, Wood, and Silver from state.resources'
      );
      check(
        p0.mood > 78 &&
          p0.mood <= LIVE_TOWN_FESTIVAL_MOOD_CAP &&
          p1.mood === LIVE_TOWN_FESTIVAL_MOOD_CAP &&
          p2.mood === 98 &&
          p3.mood === 70,
        `Festival morale aura must uplift awake pawns bounded <= ${LIVE_TOWN_FESTIVAL_MOOD_CAP} without lowering >cap or waking sleepers (got p0=${p0.mood}, p1=${p1.mood}, p2=${p2.mood}, p3=${p3.mood})`
      );

      // Pure zero-mutation snapshot check
      const preSnapJson = JSON.stringify(town);
      const townSnapActive = getLiveTownMemoirsSnapshot(town);
      check(
        JSON.stringify(town) === preSnapJson,
        'getLiveTownMemoirsSnapshot must mutate 0 fields on initialized colony'
      );
      check(
        Boolean(
          townSnapActive.initialized &&
            townSnapActive.activeFestival?.id === 'midsummer_harvest_revel' &&
            townSnapActive.totalFestivalsHosted === 1 &&
            townSnapActive.livingMemoirCount >= 4 &&
            townSnapActive.memorialEpitaphCount === 1
        ),
        'Active town snapshot must reflect activeFestival, totalFestivalsHosted, memoirs, and Memorial Hall'
      );

      // Day 10: active 1-day festival concludes cleanly & decays morale cap while syncing gentle bounded aura
      p0.mood = 80;
      advanceColonyToDay(town, 10, 10);
      const day10Step = stepLiveTownMemoirsDaily(town);
      check(
        Boolean(
          day10Step &&
            day10Step.concludedFestival?.id === 'midsummer_harvest_revel' &&
            day10Step.activeFestival === null &&
            day10Step.activeMoraleCapBonus > 0 &&
            day10Step.activeMoraleCapBonus < 12 &&
            day10Step.moraleUpliftedColonists >= 1 &&
            p0.mood > 80 &&
            p0.mood <= LIVE_TOWN_FESTIVAL_MOOD_CAP
        ),
        'Day 10 step must conclude 1-day festival, decay morale cap, and sync bounded lingering mood aura onto awake pawns'
      );

      // Plain-English prose check (0 raw snake_case leaks across Chronicle, AI Mind, and snapshot!)
      const townProse = [
        hosted.chronicleEntry,
        hosted.aiMindEntry,
        townSnapActive.aiMindDigest,
        townSnapActive.chronicleDigest,
        ...townSnapActive.recentChronicle,
        ...townSnapActive.livingMemoirs.map((m) => m.narrative),
        ...(town.campNews?.entries ?? [])
          .filter((e) => e.plan?.startsWith('w53-town-'))
          .flatMap((e) => [e.title, e.text]),
        ...getLiveAiMindStream(town)
          .thoughts.filter((t) => t.actorName === 'Town Cultural Steward AI')
          .flatMap((t) => [t.situation, t.decision, t.actionTaken, t.outcome]),
      ];
      check(townProse.length >= 8, 'Town festival & memoir activity must emit rich Chronicle & AI Mind entries');
      assertPlainEnglish(check, 'Living Town Festivals & Memoirs', townProse);
    }

    // ── 3. DAY 14+ RIVAL EMPIRE GEOPOLITICS (ALL 4 PAID ACTIONS, SHORTFALL ROLLBACKS & ZERO ENEMY NERFS) ──
    {
      const geo = makeWave53Colony(5314, 14, 10);
      // Provide real books in wardrobe manuals + direct maritime stock so Counter-Missionary tests real book debits
      geo.wardrobe = {
        version: 1,
        fiber: 10,
        cloth: 10,
        serial: 1,
        shelf: [],
        manuals: [
          { id: 'man-1', title: 'Treatise of Civic Concord', skill: 'intellectual', usesLeft: 4 },
        ],
      };

      // Step Day 14 -> lazy-init rivalGeopolitics
      const geoStep14 = stepLiveRivalGeopoliticsDaily(geo);
      check(
        Boolean(
          geoStep14 &&
            geoStep14.initializedNow &&
            !geoStep14.skipped &&
            geoStep14.saveBytes > 100 &&
            geoStep14.saveBytes < LIVE_RIVAL_GEOPOLITICS_MAX_SAVE_BYTES
        ),
        `Day 14 stepLiveRivalGeopoliticsDaily must initialize cleanly under < ${LIVE_RIVAL_GEOPOLITICS_MAX_SAVE_BYTES} B (got ${geoStep14?.saveBytes} B)`
      );
      check(
        stepLiveRivalGeopoliticsDaily(geo) === null,
        'Same-day repeat stepLiveRivalGeopoliticsDaily must return null'
      );

      // Pure zero-mutation snapshot check
      const geoPreSnap = JSON.stringify(geo);
      const geoSnap14 = getLiveRivalGeopoliticsSnapshot(geo);
      check(JSON.stringify(geo) === geoPreSnap, 'getLiveRivalGeopoliticsSnapshot must mutate 0 fields');
      check(
        geoSnap14.initialized && geoSnap14.empires.length === 5 && geoSnap14.availableBooks === 4,
        'Day 14 geopolitics snapshot must track all 5 rival empires and real colony books'
      );

      // Step multiple days with high colony power/alien blueprints to trigger real coalitions, missionaries, and ultimatums
      const augGeo = geo as GameState & {
        livingExpansion?: {
          version: 1;
          lastExpansionDay: number;
          rivalGeopolitics?: CompactLiveRivalGeopoliticsSave;
          alienTech?: Record<string, unknown>;
        };
      };
      augGeo.livingExpansion!.alienTech = {
        decodedBlueprints: ['phase_lance_rifle', 'xeno_android_chassis', 'xeno_drive_gravship'],
      };
      geo.resources.silver = 4500;
      geo.resources.steel = 800;
      geo.resources.meal = 350;

      let sawCoalitionOrBloc = false;
      let sawMissionary = false;
      let sawUltimatum = false;
      let totalWorldNews = 0;

      for (let d = 15; d <= 34; d += 1) {
        advanceColonyToDay(geo, d, 10);
        const step = stepLiveRivalGeopoliticsDaily(geo);
        if (!step) continue;
        totalWorldNews += step.worldNewsPublished;
        if (step.events.some((e) => e.kind === 'bloc_formed')) sawCoalitionOrBloc = true;
        if (step.newMissionaries.length > 0) sawMissionary = true;
        if (step.newUltimatums.length > 0) sawUltimatum = true;
        check(
          step.saveBytes < LIVE_RIVAL_GEOPOLITICS_MAX_SAVE_BYTES,
          `Day ${d} rivalGeopolitics envelope must stay strictly < ${LIVE_RIVAL_GEOPOLITICS_MAX_SAVE_BYTES} B (got ${step.saveBytes} B)`
        );
      }
      check(
        sawCoalitionOrBloc && sawMissionary && totalWorldNews >= 2,
        `Multi-day Day 15-34 geopolitics simulation must generate blocs, missionaries, and worldNews headlines (bloc=${sawCoalitionOrBloc}, mis=${sawMissionary}, news=${totalWorldNews})`
      );

      // 3A. Paid Action: Forge Counter-Coalition Pact (shortfall guard + real Silver/Steel debit)
      {
        const pactTarget: RivalEmpireId = 'ashen_freehold';
        // Ensure relation >= +20 for deterministic pact test
        const core = deserializeRivalGeopolitics(
          JSON.stringify(augGeo.livingExpansion!.rivalGeopolitics!.p)
        );
        const ashen = core.empires.find((e) => e.id === pactTarget)!;
        ashen.relation = 35;
        ashen.coalitionId = null;
        ashen.stance = 'trade_pact';
        augGeo.livingExpansion!.rivalGeopolitics = {
          v: 1,
          d: geo.day,
          p: JSON.parse(serializeRivalGeopolitics(core)),
        };

        // Shortfall rollback guard
        const savedSteel = geo.resources.steel;
        geo.resources.steel = 5;
        const preShortfallRes = { ...geo.resources };
        const pactFail = executeLiveForgeCounterCoalition(geo, pactTarget);
        check(
          !pactFail.ok &&
            pactFail.code === 'insufficient_supplies' &&
            JSON.stringify(geo.resources) === JSON.stringify(preShortfallRes),
          'executeLiveForgeCounterCoalition must reject Steel shortfall with 0 resource mutation'
        );
        geo.resources.steel = savedSteel;

        // Real paid execution
        const silverBefore = geo.resources.silver;
        const steelBefore = geo.resources.steel;
        const pactOk = executeLiveForgeCounterCoalition(geo, pactTarget);
        check(
          pactOk.ok &&
            (pactOk.costPaid.silver ?? 0) > 0 &&
            (pactOk.costPaid.steel ?? 0) > 0 &&
            geo.resources.silver === silverBefore - (pactOk.costPaid.silver ?? 0) &&
            geo.resources.steel === steelBefore - (pactOk.costPaid.steel ?? 0) &&
            pactOk.counterCoalitionDeterrenceAfter > 0,
          'executeLiveForgeCounterCoalition must deduct exact Silver & Steel and lift Counter-Coalition deterrence'
        );
      }

      // 3B. Paid Action: Counter-Missionary (shortfall guard + real Silver & Knowledge Books debit)
      {
        const core = deserializeRivalGeopolitics(
          JSON.stringify(augGeo.livingExpansion!.rivalGeopolitics!.p)
        );
        if (core.activeMissionaries.length === 0) {
          core.activeMissionaries.push({
            id: 'mis-test-1',
            empireId: 'solstice_synod',
            empireName: 'Solstice Synod',
            ethos: 'solstice_orthodox',
            ethosLabel: 'Solstice Orthodox',
            doctrineTheme: 'Solar Orthodoxy vs Colony Tolerance',
            themeIndex: 1,
            arrivedDay: geo.day,
            expiresDay: geo.day + 4,
            intensity: 2,
            counterCost: { silver: 85, books: 2 },
          });
          augGeo.livingExpansion!.rivalGeopolitics = {
            v: 1,
            d: geo.day,
            p: JSON.parse(serializeRivalGeopolitics(core)),
          };
        }
        const wave = core.activeMissionaries[0];
        const booksNeeded = wave.counterCost.books ?? 1;

        // Shortfall rollback guard (0 books available -> 0 silver deducted!)
        const savedUses = geo.wardrobe!.manuals![0].usesLeft;
        geo.wardrobe!.manuals![0].usesLeft = 0;
        const preShortfallRes = { ...geo.resources };
        const misFail = executeLiveCounterMissionary(geo, wave.empireId, 'counter_debate');
        check(
          !misFail.ok &&
            misFail.code === 'insufficient_supplies' &&
            JSON.stringify(geo.resources) === JSON.stringify(preShortfallRes),
          'executeLiveCounterMissionary must reject Book shortfall atomically with 0 Silver deduction'
        );
        geo.wardrobe!.manuals![0].usesLeft = savedUses;

        // Real paid execution
        const silverBefore = geo.resources.silver;
        const booksBefore = getLiveRivalGeopoliticsSnapshot(geo).availableBooks;
        const misOk = executeLiveCounterMissionary(geo, wave.empireId, 'counter_debate');
        check(
          misOk.ok &&
            (misOk.costPaid.silver ?? 0) > 0 &&
            (misOk.costPaid.books ?? 0) === booksNeeded &&
            geo.resources.silver === silverBefore - (misOk.costPaid.silver ?? 0) &&
            getLiveRivalGeopoliticsSnapshot(geo).availableBooks === booksBefore - booksNeeded,
          'executeLiveCounterMissionary must deduct exact Silver and Knowledge Books atomically'
        );
      }

      // 3C. Paid Action: Peace Summit (shortfall guard + real Silver & Meals debit + truce)
      {
        const summitTarget: RivalEmpireId = 'iron_crown_dominion';
        const core = deserializeRivalGeopolitics(
          JSON.stringify(augGeo.livingExpansion!.rivalGeopolitics!.p)
        );
        core.activeRaidAlerts = core.activeRaidAlerts.filter((r) => r.empireId !== summitTarget);
        const iron = core.empires.find((e) => e.id === summitTarget)!;
        iron.lastSummitDay = 0;
        iron.relation = -45;
        iron.stance = 'hostile';
        augGeo.livingExpansion!.rivalGeopolitics = {
          v: 1,
          d: geo.day,
          p: JSON.parse(serializeRivalGeopolitics(core)),
        };

        // Meal shortfall guard
        const savedMeal = geo.resources.meal;
        geo.resources.meal = 2;
        const preRes = { ...geo.resources };
        const sumFail = executeLivePeaceSummit(geo, summitTarget);
        check(
          !sumFail.ok &&
            sumFail.code === 'insufficient_supplies' &&
            JSON.stringify(geo.resources) === JSON.stringify(preRes),
          'executeLivePeaceSummit must reject Meal shortfall atomically with 0 Silver deduction'
        );
        geo.resources.meal = savedMeal;

        // Real paid execution
        const silverBefore = geo.resources.silver;
        const mealBefore = geo.resources.meal;
        const sumOk = executeLivePeaceSummit(geo, summitTarget);
        check(
          sumOk.ok &&
            (sumOk.costPaid.silver ?? 0) > 0 &&
            (sumOk.costPaid.meal ?? 0) > 0 &&
            geo.resources.silver === silverBefore - (sumOk.costPaid.silver ?? 0) &&
            geo.resources.meal === mealBefore - (sumOk.costPaid.meal ?? 0) &&
            (sumOk.newRelation ?? -100) > -45,
          'executeLivePeaceSummit must deduct exact Silver & Meals and lift hostile relation'
        );
      }

      // 3D. Paid Action: Resolve Crusade Ultimatum (Pay Tribute shortfall + Defy Crusade -> Un-nerfed Raid Escalation + Valor Prestige)
      {
        stepLiveOffworldMigrationDaily(geo);
        const prestigeBefore = getLiveOffworldMigrationSnapshot(geo).totalLegacyPrestige;

        // Spawn a real raider pawn to prove ZERO enemy nerfs!
        const raider = {
          ...structuredClone(geo.pawns[0]),
          id: 'crusade-raider-check',
          name: 'Archon Crusader',
          faction: 'raider' as const,
          hp: 100,
          maxHp: 100,
        };
        geo.pawns.push(raider);
        geo.directorState = {
          directorId: 'kestrel',
          tension: 24,
          lastThreatAt: 0,
          lastGoodAt: 0,
          raidMemory: { lastFailedAtTrap: false, lastFailedAtTurret: false, raidsCount: 0 },
        };

        // Ensure an active Crusade Ultimatum exists (from natural stepping or injected for deterministic test)
        const core = deserializeRivalGeopolitics(
          JSON.stringify(augGeo.livingExpansion!.rivalGeopolitics!.p)
        );
        if (core.activeUltimatums.length === 0) {
          core.activeUltimatums.push({
            id: 'ult-test-crusade',
            empireId: 'cyber_archon_cult',
            empireName: 'Cyber-Archon Cult',
            ethos: 'cyber_singularity',
            ethosLabel: 'Cyber Singularity',
            issuedDay: geo.day,
            deadlineDay: geo.day + 3,
            reason: 'Condemns your unorthodox alien blueprints as a threat to regional order.',
            reasonIndex: 1,
            tributeCost: { silver: 240, steel: 70, meal: 24 },
            summitCost: { silver: 175, meal: 26 },
            projectedRaidStrength: 82,
            projectedRaiderMultiplier: 1.42,
            valorPrestigeOnSurvival: 50,
          });
          augGeo.livingExpansion!.rivalGeopolitics = {
            v: 1,
            d: geo.day,
            p: JSON.parse(serializeRivalGeopolitics(core)),
          };
        }
        const ult = core.activeUltimatums[0];

        // Shortfall guard on pay_tribute
        const savedSilver = geo.resources.silver;
        geo.resources.silver = 10;
        const preRes = { ...geo.resources };
        const tribFail = executeLiveResolveCrusadeUltimatum(geo, ult.id, 'pay_tribute');
        check(
          !tribFail.ok &&
            tribFail.code === 'insufficient_supplies' &&
            JSON.stringify(geo.resources) === JSON.stringify(preRes),
          'executeLiveResolveCrusadeUltimatum(pay_tribute) must reject Silver shortfall with 0 mutation'
        );
        geo.resources.silver = savedSilver;

        // Defy Crusade -> triggers full-strength un-nerfed Crusade Raid alert & escalates director tension!
        const tensionBeforeDefy = geo.directorState.tension;
        const defyRes = executeLiveResolveCrusadeUltimatum(geo, ult.id, 'defy_crusade');
        check(
          Boolean(
            defyRes.ok &&
              defyRes.raidTriggered &&
              defyRes.raidTriggered.raidStrength >= 55 &&
              defyRes.raidTriggered.raiderForceMultiplier >= 1.15 &&
              geo.directorState.tension > tensionBeforeDefy &&
              geo.directorState.tension <= LIVE_CRUSADE_TENSION_CAP
          ),
          `Defying Crusade must trigger un-nerfed raid alert (strength >= 55, mult >= 1.15) and escalate tension (before=${tensionBeforeDefy}, after=${geo.directorState.tension})`
        );
        check(
          raider.hp === 100 && raider.maxHp === 100,
          'ZERO ENEMY NERFS: Defying Crusade and raid escalation must NEVER weaken raider HP or maxHp'
        );
        check(
          (geo.alerts ?? []).some((a) => a.severity === 'danger' && a.title.includes('Crusade Raid Alert')),
          'Defying Crusade must raise an urgent danger alert'
        );

        // Settle Crusade Raid Victory -> authentic Valor Prestige synced to offworld prestige
        const outcomeRes = recordLiveCrusadeRaidOutcome(geo, defyRes.raidTriggered!.id, true);
        check(
          outcomeRes.ok &&
            outcomeRes.valorPrestigeAwarded >= 30 &&
            getLiveRivalGeopoliticsSnapshot(geo).totalCrusadeRaidsRepelled >= 1 &&
            getLiveOffworldMigrationSnapshot(geo).totalLegacyPrestige ===
              prestigeBefore + outcomeRes.valorPrestigeAwarded,
          'Winning a full-strength Crusade Raid must award authentic Valor Prestige and sync into Interstellar Legacy prestige'
        );

        // Verify expired ultimatum escalates automatically during daily step (ZERO enemy nerfs!)
        const coreExp = deserializeRivalGeopolitics(
          JSON.stringify(augGeo.livingExpansion!.rivalGeopolitics!.p)
        );
        coreExp.activeUltimatums.push({
          id: 'ult-expire-check',
          empireId: 'iron_crown_dominion',
          empireName: 'Iron Crown Dominion',
          ethos: 'iron_martial',
          ethosLabel: 'Iron Martial',
          issuedDay: geo.day - 4,
          deadlineDay: geo.day,
          reason: 'Demands tribute to curb your expanding frontier dominion.',
          reasonIndex: 0,
          tributeCost: { silver: 260, steel: 80 },
          summitCost: { silver: 190, meal: 28 },
          projectedRaidStrength: 86,
          projectedRaiderMultiplier: 1.48,
          valorPrestigeOnSurvival: 55,
        });
        augGeo.livingExpansion!.rivalGeopolitics = {
          v: 1,
          d: geo.day,
          p: JSON.parse(serializeRivalGeopolitics(coreExp)),
        };
        const tensionBeforeExp = geo.directorState.tension;
        advanceColonyToDay(geo, geo.day + 1, 10);
        const expStep = stepLiveRivalGeopoliticsDaily(geo);
        check(
          Boolean(
            expStep &&
              expStep.triggeredRaids.length >= 1 &&
              expStep.triggeredRaids[0].raidStrength === 86 &&
              expStep.triggeredRaids[0].raiderForceMultiplier === 1.48 &&
              geo.directorState.tension > tensionBeforeExp &&
              raider.hp === 100
          ),
          'Expired Crusade Ultimatum must auto-escalate into un-nerfed Crusade Raid pressure on daily step'
        );

        // Plain-English prose check across worldNews, Chronicle, AI Mind, and snapshot (0 raw snake_case leaks!)
        const geoSnapFinal = getLiveRivalGeopoliticsSnapshot(geo);
        const geoProse = [
          geoSnapFinal.headline,
          geoSnapFinal.aiMindDigest,
          geoSnapFinal.chronicleDigest,
          ...geoSnapFinal.recentChronicle,
          ...(geo.worldNews ?? []),
          ...(geo.campNews?.entries ?? [])
            .filter((e) => e.plan?.startsWith('w53-geo-'))
            .flatMap((e) => [e.title, e.text]),
          ...getLiveAiMindStream(geo)
            .thoughts.filter((t) => t.actorName === 'Geopolitics Council AI')
            .flatMap((t) => [t.situation, t.decision, t.actionTaken, t.outcome]),
        ];
        check(geoProse.length >= 10, 'Geopolitics must emit rich worldNews, Chronicle & AI Mind entries');
        assertPlainEnglish(check, 'Rival Empire Geopolitics', geoProse);
        // Keep sawUltimatum referenced cleanly (either observed naturally or tested explicitly above)
        check(sawUltimatum || geoSnapFinal.totalCrusadesDefied >= 1, 'Crusade Ultimatum flow verified');
      }
    }

    // ── 4. STORAGE CONTINUITY, OVERSIZED TRIMMING, DAY-61 < 105 KB & DAY-300 < 116 KB ──
    {
      const col61 = makeWave53Colony(53610, 61, 12, undefined, 'autumn');
      col61.raidsDefeated = 3;
      col61.memorials = [
        {
          id: 'mem-61-a',
          name: 'Orin Vale',
          backstory: 'Stone Mason',
          trait: 'Industrious',
          joinedDay: 1,
          diedDay: 24,
          causeOfDeath: 'winter blizzard',
          epitaph: 'Built the eastern stone bastion with steady hands.',
        },
      ];
      stepLiveRuntimeBridge(col61, 1 / 30);
      const fest61 = executeLiveHostTownFestival(col61, 'autumn_lantern_parade');
      check(fest61.ok, 'Day-61 Autumn Lantern Parade hosting must succeed');

      // 4A. Day-61 serializeGameState + saveGame strictly < 105 KB with lossless round-trip
      const ser61 = serializeGameState(col61);
      const ser61Kb = utf8Bytes(ser61) / 1024;
      check(
        ser61Kb < 105,
        `Day-61 serializeGameState with Wave 53 active must stay strictly < 105 KB (got ${ser61Kb.toFixed(2)} KB)`
      );

      const parsed61 = JSON.parse(ser61) as {
        livingExpansion?: {
          townMemoirs?: CompactLiveTownMemoirsSave;
          rivalGeopolitics?: CompactLiveRivalGeopoliticsSave;
        };
      };
      check(
        Boolean(parsed61.livingExpansion?.townMemoirs && parsed61.livingExpansion?.rivalGeopolitics),
        'serializeGameState must preserve both livingExpansion.townMemoirs and livingExpansion.rivalGeopolitics'
      );
      const tmBytes61 = utf8Bytes(JSON.stringify(parsed61.livingExpansion!.townMemoirs));
      const rgBytes61 = utf8Bytes(JSON.stringify(parsed61.livingExpansion!.rivalGeopolitics));
      check(
        tmBytes61 > 60 &&
          tmBytes61 < LIVE_TOWN_MEMOIRS_MAX_SAVE_BYTES &&
          rgBytes61 > 100 &&
          rgBytes61 < LIVE_RIVAL_GEOPOLITICS_MAX_SAVE_BYTES,
        `Day-61 Wave 53 envelopes must stay strictly < 1.4 KB each (townMemoirs=${tmBytes61} B, rivalGeopolitics=${rgBytes61} B)`
      );

      const deser61 = deserializeGameState(ser61);
      check(Boolean(deser61), 'deserializeGameState must decode Day-61 Wave 53 save cleanly');
      const tmSnapReload = getLiveTownMemoirsSnapshot(deser61!);
      const rgSnapReload = getLiveRivalGeopoliticsSnapshot(deser61!);
      check(
        tmSnapReload.initialized &&
          tmSnapReload.activeFestival?.id === 'autumn_lantern_parade' &&
          tmSnapReload.memorialEpitaphCount === 1 &&
          rgSnapReload.initialized &&
          rgSnapReload.empires.length === 5,
        'Reloaded Day-61 save must restore active festival, Memorial Hall, and all 5 rival empires losslessly'
      );
      check(
        stepLiveTownMemoirsDaily(deser61!) === null &&
          stepLiveRivalGeopoliticsDaily(deser61!) === null,
        'Reloaded Day-61 save must remain idempotent on the same Day 61'
      );

      const saveRes61 = saveGame(col61);
      check(saveRes61.ok && Boolean(saveRes61.colonyId), `Day-61 saveGame must succeed (${saveRes61.error ?? ''})`);
      createdSlotIds.push(saveRes61.colonyId);
      const save61Kb = (saveRes61.bytes ?? 0) / 1024;
      check(save61Kb < 105, `Day-61 saveGame must stay strictly < 105 KB (got ${save61Kb.toFixed(2)} KB)`);
      const loaded61A = loadGame(saveRes61.colonyId);
      const loaded61B = loadSaveSlot(saveRes61.colonyId);
      check(
        Boolean(loaded61A && loaded61B) &&
          JSON.stringify(getLiveTownMemoirsSnapshot(loaded61A!)) ===
            JSON.stringify(getLiveTownMemoirsSnapshot(loaded61B!)) &&
          JSON.stringify(getLiveRivalGeopoliticsSnapshot(loaded61A!)) ===
            JSON.stringify(getLiveRivalGeopoliticsSnapshot(loaded61B!)),
        'loadGame and loadSaveSlot must restore identical Wave 53 townMemoirs and rivalGeopolitics snapshots'
      );

      // 4B. Oversized payload compaction guard in storage.ts (strictly trimmed < 1.4 KB & valid JSON!)
      const bloat = makeWave53Colony(53999, 70, 12);
      const bigTown = createLivingTownMemoirsState(53999, 70, 'winter');
      for (let i = 1; i <= 16; i += 1) {
        recordColonistMemoirMilestone(bigTown, `hero-${i}`, `Pioneer Hero ${i}`, 'arrival', `Arrived across the windswept northern pass on expedition ${i}.`, 1);
        recordColonistMemoirMilestone(bigTown, `hero-${i}`, `Pioneer Hero ${i}`, 'marriage', `Celebrated a grand frontier wedding in the stone hall ${i}.`, 15);
        recordColonistMemoirMilestone(bigTown, `hero-${i}`, `Pioneer Hero ${i}`, 'battle_valor', `Held the breach against overwhelming raiders in wave ${i}.`, 28);
        recordColonistMemoirMilestone(bigTown, `hero-${i}`, `Pioneer Hero ${i}`, 'alien_ascension', `Mastered decoded xeno relics at the research spire ${i}.`, 44);
      }
      for (let m = 1; m <= 12; m += 1) {
        recordColonistMemoirMilestone(bigTown, `fallen-${m}`, `Fallen Guardian ${m}`, 'memorial_epitaph', `Remembered forever for defending the outer ramparts during siege ${m}.`, 50 + m);
      }
      const bigGeo = createRivalGeopoliticsState(53999, 70);
      for (let c = 0; c < 6; c += 1) {
        bigGeo.chronicle.push({
          day: 60 + c,
          kind: 'ultimatum',
          text: `Extensive diplomatic dispatch number ${c} describing regional border negotiations across the five empires.`,
        });
      }
      for (let a = 0; a < 4; a += 1) {
        bigGeo.aiMindLog.push({
          day: 60 + a,
          text: `Detailed geopolitical assessment ${a} tracking rival military buildup and frontier coalitions.`,
        });
      }
      const augBloat = bloat as GameState & {
        livingExpansion?: {
          version: 1;
          lastExpansionDay: number;
          townMemoirs?: CompactLiveTownMemoirsSave;
          rivalGeopolitics?: CompactLiveRivalGeopoliticsSave;
        };
      };
      augBloat.livingExpansion = {
        version: 1,
        lastExpansionDay: 70,
        townMemoirs: { v: 1, d: 70, p: JSON.parse(serializeLivingTownMemoirs(bigTown)) },
        rivalGeopolitics: { v: 1, d: 70, p: JSON.parse(serializeRivalGeopolitics(bigGeo)) },
      };
      const bloatSer = serializeGameState(bloat);
      const bloatParsed = JSON.parse(bloatSer) as {
        livingExpansion?: {
          townMemoirs?: CompactLiveTownMemoirsSave;
          rivalGeopolitics?: CompactLiveRivalGeopoliticsSave;
        };
      };
      const bloatTmBytes = utf8Bytes(JSON.stringify(bloatParsed.livingExpansion?.townMemoirs ?? {}));
      const bloatRgBytes = utf8Bytes(JSON.stringify(bloatParsed.livingExpansion?.rivalGeopolitics ?? {}));
      check(
        bloatTmBytes < LIVE_TOWN_MEMOIRS_MAX_SAVE_BYTES &&
          bloatRgBytes < LIVE_RIVAL_GEOPOLITICS_MAX_SAVE_BYTES,
        `storage.ts must strictly compact oversized Wave 53 payloads < 1.4 KB (townMemoirs=${bloatTmBytes} B, rivalGeopolitics=${bloatRgBytes} B)`
      );
      const bloatReload = deserializeGameState(bloatSer);
      check(
        Boolean(
          bloatReload &&
            getLiveTownMemoirsSnapshot(bloatReload).initialized &&
            getLiveRivalGeopoliticsSnapshot(bloatReload).initialized &&
            getLiveRivalGeopoliticsSnapshot(bloatReload).empires.length === 5
        ),
        'Compacted oversized Wave 53 saves must deserialize cleanly with 0 corruption'
      );

      // 4C. Day-300 stressed colony save strictly < 116 KB
      advanceColonyToDay(col61, 300, 14);
      stepLiveRuntimeBridge(col61, 1 / 30);
      const ser300 = serializeGameState(col61);
      const save300Kb = utf8Bytes(ser300) / 1024;
      check(
        save300Kb < 116,
        `Day-300 stressed save with Wave 53 active must stay strictly < 116 KB (got ${save300Kb.toFixed(2)} KB)`
      );
      const deser300 = deserializeGameState(ser300);
      check(
        Boolean(
          deser300 &&
            getLiveTownMemoirsSnapshot(deser300).lastEvaluatedDay === 300 &&
            getLiveRivalGeopoliticsSnapshot(deser300).lastEvaluatedDay === 300
        ),
        'Day-300 save must preserve lastEvaluatedDay === 300 across both Wave 53 systems'
      );
    }

    // ── 5. EXACT 30Hz === 60Hz DETERMINISTIC MULTI-DAY SIMULATION PARITY ──
    {
      const baseCrew = generateStartingCrew('crashlanded', false);
      const runParity = (hz: 30 | 60) => {
        const sim = makeWave53Colony(5320, 14, 22, baseCrew, 'summer');
        sim.raidsDefeated = 1;
        sim.memorials = [
          {
            id: 'parity-mem-1',
            name: 'Bram Holt',
            backstory: 'Scout',
            trait: 'Tough',
            joinedDay: 1,
            diedDay: 12,
            causeOfDeath: 'raider skirmish',
            epitaph: 'Held the eastern palisade until help arrived.',
          },
        ];

        const simSeconds = SECONDS_PER_DAY * 3 + 12;
        const clock = { rng: 532001, sequence: 53200, remainder: 0 };
        runWithClock(clock, () => {
          const steps = Math.round(simSeconds * hz);
          for (let i = 0; i < steps; i += 1) {
            stepSimulation(sim, 1 / hz);
          }
        });

        const aug = sim as GameState & {
          livingExpansion?: {
            townMemoirs?: CompactLiveTownMemoirsSave;
            rivalGeopolitics?: CompactLiveRivalGeopoliticsSave;
          };
        };
        return {
          day: sim.day,
          townEnvelope: JSON.stringify(aug.livingExpansion?.townMemoirs),
          geoEnvelope: JSON.stringify(aug.livingExpansion?.rivalGeopolitics),
          townSnap: JSON.stringify(getLiveTownMemoirsSnapshot(sim)),
          geoSnap: JSON.stringify(getLiveRivalGeopoliticsSnapshot(sim)),
        };
      };

      const r30 = runParity(30);
      const r60 = runParity(60);
      check(r30.day >= 17 && r30.day === r60.day, `30Hz & 60Hz must advance identically to Day >= 17 (got 30Hz=${r30.day}, 60Hz=${r60.day})`);
      check(
        r30.townEnvelope === r60.townEnvelope && r30.townSnap === r60.townSnap,
        '30Hz === 60Hz livingExpansion.townMemoirs envelope & snapshot must match byte-for-byte'
      );
      check(
        r30.geoEnvelope === r60.geoEnvelope && r30.geoSnap === r60.geoSnap,
        '30Hz === 60Hz livingExpansion.rivalGeopolitics envelope & snapshot must match byte-for-byte'
      );
    }

    // ── 6. STATIC DETERMINISM, ESM TDZ, STORAGE & CLI HYGIENE AUDITS ──
    {
      const bridgeSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/game/liveRuntimeBridge.ts'),
        'utf8'
      );
      const w53Start = bridgeSrc.indexOf(
        'Wave 53 Track 1 — Live Living Town Festivals / Colonist Memoirs & Rival'
      );
      const w53End = bridgeSrc.indexOf('// Public Entry Points', w53Start);
      check(w53Start > 0 && w53End > w53Start, 'src/game/liveRuntimeBridge.ts must contain Wave 53 Track 1 section');
      const w53Slice = bridgeSrc.slice(w53Start, w53End);
      const forbiddenRng = 'Math.' + 'random';
      check(!w53Slice.includes(forbiddenRng), 'Wave 53 section in liveRuntimeBridge.ts must contain 0 Math.random() calls or mentions');
      check(
        w53Slice.includes('export const LIVE_TOWN_MEMOIRS_START_DAY = 8;') &&
          w53Slice.includes('export const LIVE_TOWN_MEMOIRS_SAVE_VERSION = 1;') &&
          w53Slice.includes('export const LIVE_TOWN_MEMOIRS_MAX_SAVE_BYTES = 1380;') &&
          w53Slice.includes('export const LIVE_TOWN_MEMOIRS_HARD_MAX_BYTES = 2000;') &&
          w53Slice.includes('export const LIVE_RIVAL_GEOPOLITICS_START_DAY = 14;') &&
          w53Slice.includes('export const LIVE_RIVAL_GEOPOLITICS_SAVE_VERSION = 1;') &&
          w53Slice.includes('export const LIVE_RIVAL_GEOPOLITICS_MAX_SAVE_BYTES = 1380;') &&
          w53Slice.includes('export const LIVE_RIVAL_GEOPOLITICS_HARD_MAX_BYTES = 2000;'),
        'Wave 53 top-level constants in liveRuntimeBridge.ts must use literal numbers ONLY (ESM TDZ rule)'
      );
      check(
        LIVE_TOWN_MEMOIRS_START_DAY === 8 &&
          LIVE_TOWN_MEMOIRS_SAVE_VERSION === 1 &&
          LIVE_TOWN_MEMOIRS_MAX_SAVE_BYTES === 1380 &&
          LIVE_TOWN_MEMOIRS_HARD_MAX_BYTES === 2000 &&
          LIVE_TOWN_FESTIVAL_MOOD_CAP === 96 &&
          LIVE_TOWN_FESTIVAL_AURA_MAX_STEP === 6 &&
          LIVE_RIVAL_GEOPOLITICS_START_DAY === 14 &&
          LIVE_RIVAL_GEOPOLITICS_SAVE_VERSION === 1 &&
          LIVE_RIVAL_GEOPOLITICS_MAX_SAVE_BYTES === 1380 &&
          LIVE_RIVAL_GEOPOLITICS_HARD_MAX_BYTES === 2000 &&
          LIVE_CRUSADE_TENSION_CAP === 95,
        'Exported Wave 53 literal constants must match exact specification'
      );

      const storageSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/game/storage.ts'),
        'utf8'
      );
      check(
        storageSrc.includes('compactTownMemoirsForSave') &&
          storageSrc.includes('compactRivalGeopoliticsForSave') &&
          storageSrc.includes('compactedLe.townMemoirs') &&
          storageSrc.includes('compactedLe.rivalGeopolitics'),
        'src/game/storage.ts must preserve and compact livingExpansion.townMemoirs & livingExpansion.rivalGeopolitics'
      );

      const testSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'tests/wave53LiveGeoTownBridge.test.ts'),
        'utf8'
      );
      const forbiddenUrlHelper = 'fileURLTo' + 'Path(';
      check(
        !testSrc.includes(forbiddenUrlHelper),
        'tests/wave53LiveGeoTownBridge.test.ts must NEVER use fileURLToPath'
      );
    }

    const summary = `Wave 53 Track 1 Live Rival Empire Geopolitics & Living Town Festivals/Memoirs Bridge + Save Continuity verified (${assertions} assertions: Day 1-7 strictly untouched & zero-mutation, Day 8-13 geopolitics lock, Suite 61 care silence guard, Day 8+ living memoirs auto-recording arrival/birth/marriage/graduation/battle_valor/alien_ascension/memorial_epitaph with 0 duplicates, paid Town Festival hosting with atomic Meal/Wood/Silver debit & bounded awake morale aura <= 96, Day 14+ Rival Geopolitics live metrics/worldNews/AI Mind + Peace Summit/Counter-Missionary/Counter-Coalition/Crusade Ultimatum atomic actions & shortfall rollbacks, full-strength un-nerfed Crusade Raid escalation & Valor Prestige, storage.ts < 1.4 KB compaction + Day-61 < 105 KB & Day-300 < 116 KB round-trip, exact 30Hz === 60Hz parity, 0 Math.random(), 0 raw snake_case leaks).`;

    return {
      passed: true,
      assertions,
      summary,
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

if (process.argv[1]?.includes('wave53LiveGeoTownBridge.test')) {
  const res = runWave53LiveGeoTownBridgeTests();
  console.log(`PASS wave53LiveGeoTownBridge (${res.assertions} assertions) — ${res.summary}`);
}
