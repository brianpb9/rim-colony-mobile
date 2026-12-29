import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  buildWave53RivalGeopoliticsViewModel,
  executeWave53CounterMissionary,
  executeWave53ForgeCounterCoalition,
  executeWave53PeaceSummit,
  executeWave53ResolveUltimatum,
  WorldModal,
} from '../src/components/WorldModal';
import {
  buildWave53TownMemoirsViewModel,
  CharacterProfileModal,
  executeWave53HostTownFestival,
} from '../src/components/CharacterProfileModal';
import { SECONDS_PER_DAY } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  computeCounterCoalitionCost,
  computeCounterMissionaryCost,
  computePeaceSummitCost,
  createRivalGeopoliticsState,
  RIVAL_EMPIRE_CATALOG,
  RIVAL_EMPIRE_IDS,
  RIVAL_GEOPOLITICS_MAX_SAVE_BYTES,
  serializeRivalGeopolitics,
  type RivalGeopoliticsState,
} from '../src/game/systems/rivalGeopolitics';
import {
  createLivingTownMemoirsState,
  LIVING_TOWN_MEMOIRS_MAX_SAVE_BYTES,
  MILESTONE_CEREMONY_IDS,
  recordColonistMemoirMilestone,
  serializeLivingTownMemoirs,
  TOWN_FESTIVAL_CATALOG,
  type LivingTownMemoirsState,
} from '../src/game/systems/livingTownMemoirs';
import type { GameState } from '../src/game/types';

type StateWithWave53Living = GameState & {
  livingExpansion?: {
    rivalGeopolitics?: unknown;
    townMemoirs?: unknown;
    norlandCourt?: unknown;
    [key: string]: unknown;
  };
};

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai|kapal|bintang|tutup|suasana|alasan|kelaparan|warga|bahaya|tidur|makan|muat|bantuan|perintah)\b/i;

const FORBIDDEN_RAW_SNAKE_IDS =
  /\b(?:iron_crown_dominion|solstice_synod|ashen_freehold|emerald_covenant|cyber_archon_cult|iron_martial|solstice_orthodox|free_mercantile|verdant_harmony|cyber_singularity|trade_pact|trade_bloc|anti_colony_coalition|counter_coalition|pay_tribute|summit_parley|defy_crusade|tolerate_integrate|counter_debate|bloc_formed|crusade_raid|raid_outcome|empire_not_found|ultimatum_not_found|insufficient_supplies|summit_cooldown|no_active_missionary|relation_too_low|already_in_counter_coalition|empire_at_crusade|spring_blossom_fair|midsummer_harvest_revel|autumn_lantern_parade|winter_hearth_solstice|grand_wedding_banquet|schoolhouse_graduation_feast|alien_tech_exhibition|blossom_parade|harvest_bonfire|lantern_procession|solstice_hearth|wedding_banquet|graduation_feast|xeno_showcase|masterwork_craft|battle_valor|alien_ascension|offworld_voyage|memorial_epitaph|unknown_festival|wrong_season|festival_already_active|on_cooldown|no_participants|living_memoir|memorial_hall|duplicate_skipped|raw_food)\b/;

function makeWave53TestColony(seed = 530201, day = 16): StateWithWave53Living {
  const s = runWithClock({ rng: seed, sequence: 5302, remainder: 0 }, () =>
    createInitialGameState(
      'Hearthcrest Watch',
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
  ) as StateWithWave53Living;

  s.day = day;
  s.hour = 11;
  s.gameTime = day * SECONDS_PER_DAY;
  s.season = 'autumn';
  s.weather = { type: 'clear', endsAt: (day + 2) * SECONDS_PER_DAY };
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');

  const names = ['Elena Vance', 'Marcus Hale', 'Sera Lin', 'Toby Reed', 'Nora Pike'];
  while (s.pawns.length < 5 && s.pawns.length > 0) {
    const base = s.pawns[0];
    s.pawns.push({
      ...base,
      id: `w53-col-${s.pawns.length + 1}`,
      name: names[s.pawns.length] ?? `Settler ${s.pawns.length + 1}`,
      skills: { ...base.skills },
      roles: { ...base.roles },
      thoughts: [],
      memories: [],
    });
  }
  for (let i = 0; i < s.pawns.length; i += 1) {
    const p = s.pawns[i];
    p.id = `w53-col-${i + 1}`;
    p.name = names[i] ?? p.name;
    p.dead = false;
    p.downed = false;
    p.hp = p.maxHp || 100;
    p.age = 24 + i * 3;
    p.isYouth = false;
  }

  Object.assign(s.resources, {
    wood: 500,
    stone: 260,
    steel: 420,
    raw_food: 120,
    meal: 180,
    medicine: 30,
    silver: 1400,
    component: 18,
    chemfuel: 120,
  });
  (s.resources as unknown as Record<string, number>).books = 4;

  return s;
}

function seedActiveGeopoliticsCrisis(day = 18): RivalGeopoliticsState {
  const geo = createRivalGeopoliticsState(530299, day);
  geo.lastSimulatedDay = day;

  const iron = geo.empires.find((e) => e.id === 'iron_crown_dominion')!;
  const solstice = geo.empires.find((e) => e.id === 'solstice_synod')!;
  const ashen = geo.empires.find((e) => e.id === 'ashen_freehold')!;
  const emerald = geo.empires.find((e) => e.id === 'emerald_covenant')!;
  const cyber = geo.empires.find((e) => e.id === 'cyber_archon_cult')!;

  iron.relation = -58;
  iron.stance = 'crusade';
  iron.crusadeActiveUntilDay = day + 4;
  iron.territoryCount = 4;
  iron.militaryStrength = 82;

  solstice.relation = -16;
  solstice.stance = 'tense';

  ashen.relation = 34;
  ashen.stance = 'trade_pact';

  emerald.relation = 28;
  emerald.stance = 'trade_pact';

  cyber.relation = -44;
  cyber.stance = 'hostile';
  cyber.territoryCount = 3;
  cyber.militaryStrength = 72;

  geo.blocs.push({
    id: 'bloc-anti-1',
    name: 'Iron Axis Coalition',
    kind: 'anti_colony_coalition',
    leaderId: 'iron_crown_dominion',
    memberIds: ['iron_crown_dominion', 'cyber_archon_cult'],
    formedDay: day - 2,
    threatLevel: 68,
  });
  iron.coalitionId = 'bloc-anti-1';
  cyber.coalitionId = 'bloc-anti-1';
  geo.coalitionThreat = 68;
  geo.counterCoalitionDeterrence = 0;

  geo.activeUltimatums.push({
    id: 'ult-1',
    empireId: 'iron_crown_dominion',
    empireName: RIVAL_EMPIRE_CATALOG.iron_crown_dominion.name,
    ethos: RIVAL_EMPIRE_CATALOG.iron_crown_dominion.ethos,
    ethosLabel: RIVAL_EMPIRE_CATALOG.iron_crown_dominion.ethosLabel,
    issuedDay: day - 1,
    deadlineDay: day + 2,
    reason: 'Demands tribute to curb your expanding frontier dominion.',
    reasonIndex: 0,
    tributeCost: { silver: 185, steel: 55, meal: 20 },
    summitCost: { silver: 165, meal: 26 },
    projectedRaidStrength: 86,
    projectedRaiderMultiplier: 1.48,
    valorPrestigeOnSurvival: 52,
  });

  geo.activeMissionaries.push({
    id: 'mis-1',
    empireId: 'solstice_synod',
    empireName: RIVAL_EMPIRE_CATALOG.solstice_synod.name,
    ethos: RIVAL_EMPIRE_CATALOG.solstice_synod.ethos,
    ethosLabel: RIVAL_EMPIRE_CATALOG.solstice_synod.ethosLabel,
    doctrineTheme: 'Solar Orthodoxy vs Colony Tolerance',
    themeIndex: 1,
    arrivedDay: day - 1,
    expiresDay: day + 3,
    intensity: 2,
    counterCost: { silver: 75, books: 1 },
  });

  geo.chronicle.push({
    day: day - 1,
    kind: 'ultimatum',
    text: 'Iron Crown Dominion issued a 3-day Crusade Ultimatum at the border.',
  });

  return geo;
}

function seedRichTownMemoirs(day = 12, heroId = 'w53-col-1', heroName = 'Elena Vance'): LivingTownMemoirsState {
  const town = createLivingTownMemoirsState(530288, day, 'autumn');

  recordColonistMemoirMilestone(
    town,
    heroId,
    heroName,
    'arrival',
    'Landed at Hearthcrest Watch to raise the first timber palisade.',
    1
  );
  recordColonistMemoirMilestone(
    town,
    heroId,
    heroName,
    'masterwork_craft',
    'Forged a masterwork frontier rifle celebrated across town.',
    7
  );
  recordColonistMemoirMilestone(
    town,
    heroId,
    heroName,
    'battle_valor',
    'Held the east barricade during a winter raider assault.',
    10
  );

  // Record a fallen hero into the Memorial Hall archive
  recordColonistMemoirMilestone(
    town,
    'w53-fallen-1',
    'Gideon Voss',
    'battle_valor',
    'Shielded wounded medics during the south gate breach.',
    6
  );
  recordColonistMemoirMilestone(
    town,
    'w53-fallen-1',
    'Gideon Voss',
    'memorial_epitaph',
    'Fell holding the gate so Hearthcrest Watch could see dawn.',
    9
  );

  return town;
}

function utf8Bytes(obj: unknown): number {
  return new TextEncoder().encode(JSON.stringify(obj)).length;
}

function stripTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&ldquo;|&rdquo;|&ndash;|&middot;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractJsxButtonOpenTags(source: string): string[] {
  const tags: string[] = [];
  let cursor = 0;
  while (cursor < source.length) {
    const start = source.indexOf('<button', cursor);
    if (start === -1) break;
    const nextChar = source[start + 7];
    if (nextChar && !/[\s/>]/.test(nextChar)) {
      cursor = start + 7;
      continue;
    }
    let i = start + 7;
    let braceDepth = 0;
    let quote: string | null = null;
    while (i < source.length) {
      const ch = source[i];
      if (quote) {
        if (ch === '\\') {
          i += 2;
          continue;
        }
        if (ch === quote) quote = null;
      } else {
        if (ch === '"' || ch === "'" || ch === '`') {
          quote = ch;
        } else if (ch === '{') {
          braceDepth += 1;
        } else if (ch === '}') {
          braceDepth = Math.max(0, braceDepth - 1);
        } else if (ch === '>' && braceDepth === 0) {
          tags.push(source.slice(start, i + 1));
          cursor = i + 1;
          break;
        }
      }
      i += 1;
    }
    if (i >= source.length) break;
  }
  return tags;
}

export function runWave53GeoMemoirsUiTests(): {
  passed: boolean;
  assertions: number;
  summary: string;
} {
  let assertions = 0;
  const check = (cond: boolean, label: string) => {
    assertions += 1;
    if (!cond) {
      throw new Error(`Wave 53 Geo & Memoirs UI assertion failed: ${label}`);
    }
  };

  // =========================================================================
  // 1. Rival Geopolitics Day 1 Locked State & All 3 Storage Formats (0 Mutation)
  // =========================================================================
  {
    const day1 = makeWave53TestColony(530201, 1);
    const beforeVm = JSON.stringify(day1);
    const vm = buildWave53RivalGeopoliticsViewModel(day1);
    check(
      JSON.stringify(day1) === beforeVm,
      'Day 1 buildWave53RivalGeopoliticsViewModel performs ZERO mutations'
    );
    check(
      vm.isLiveState === false &&
        vm.day === 1 &&
        vm.minUnlockDay === 14 &&
        vm.unlocked === false &&
        vm.daysUntilUnlock === 13,
      'Day 1 Rival Geopolitics reports unlocked=false with 13 days until Day 14 unlock'
    );
    check(
      Boolean(vm.lockedNotice?.includes('Day 14')) && Boolean(vm.lockedNotice?.includes('13 days')),
      'Day 1 Rival Geopolitics lockedNotice explains Day 14 unlock countdown'
    );
    check(
      vm.empires.length === RIVAL_EMPIRE_IDS.length &&
        vm.empires.every(
          (e) =>
            e.peaceSummit.canConvene === false &&
            e.counterCoalition.canForge === false &&
            Boolean(e.peaceSummit.disabledReason?.includes('Unlocks Day 14'))
        ),
      'Day 1 exposes all 5 Rival Empires with actions cleanly gated until Day 14'
    );

    // All 4 paid UI actions strictly reject Day 1 with 0 deduction & 0 mutation
    const beforeActions = JSON.stringify(day1);
    const rSummit = executeWave53PeaceSummit(day1, 'iron_crown_dominion');
    const rMis = executeWave53CounterMissionary(day1, 'solstice_synod', 'counter_debate');
    const rCoal = executeWave53ForgeCounterCoalition(day1, 'ashen_freehold');
    const rUlt = executeWave53ResolveUltimatum(day1, 'ult-1', 'pay_tribute');
    check(
      !rSummit.ok &&
        rSummit.code === 'locked_day' &&
        !rMis.ok &&
        rMis.code === 'locked_day' &&
        !rCoal.ok &&
        rCoal.code === 'locked_day' &&
        !rUlt.ok &&
        rUlt.code === 'locked_day' &&
        JSON.stringify(day1) === beforeActions,
      'All 4 Rival Geopolitics actions reject Day 1 with code=locked_day and ZERO mutation'
    );

    // Verify reading all 3 livingExpansion.rivalGeopolitics formats without mutation
    const crisis = seedActiveGeopoliticsCrisis(18);
    const compactJson = serializeRivalGeopolitics(crisis);
    const formats: Array<[string, unknown]> = [
      ['compact {v:1,d,p} envelope', { v: 1, d: 18, p: JSON.parse(compactJson) }],
      ['raw JSON string', compactJson],
      ['direct RivalGeopoliticsState object', crisis],
    ];

    for (const [label, payload] of formats) {
      const s = makeWave53TestColony(530205, 18);
      s.livingExpansion = { rivalGeopolitics: payload };
      const snapBefore = JSON.stringify(s);
      const parsedVm = buildWave53RivalGeopoliticsViewModel(s);
      check(
        JSON.stringify(s) === snapBefore,
        `buildWave53RivalGeopoliticsViewModel (${label}) performs ZERO mutations`
      );
      check(
        parsedVm.isLiveState === true &&
          parsedVm.unlocked === true &&
          parsedVm.empires.length === 5 &&
          parsedVm.blocs.length === 1 &&
          parsedVm.activeUltimatums.length === 1 &&
          parsedVm.activeMissionaries.length === 1 &&
          parsedVm.coalitionThreat === 68,
        `buildWave53RivalGeopoliticsViewModel parses ${label} accurately`
      );
    }
  }

  // =========================================================================
  // 2. Rival Geopolitics Paid Actions, Shortfall Guards & Compact Persistence
  // =========================================================================
  {
    const s = makeWave53TestColony(530210, 18);
    const crisis = seedActiveGeopoliticsCrisis(18);
    s.livingExpansion = {
      rivalGeopolitics: { v: 1, d: 18, p: JSON.parse(serializeRivalGeopolitics(crisis)) },
    };

    // Shortfall guards when colony is broke -> 0 deduction & 0 mutation
    const broke = makeWave53TestColony(530211, 18);
    broke.livingExpansion = {
      rivalGeopolitics: { v: 1, d: 18, p: JSON.parse(serializeRivalGeopolitics(crisis)) },
    };
    broke.resources.silver = 10;
    broke.resources.meal = 2;
    broke.resources.steel = 5;
    (broke.resources as unknown as Record<string, number>).books = 0;

    const brokeVm = buildWave53RivalGeopoliticsViewModel(broke);
    check(
      brokeVm.activeUltimatums[0].canPayTribute === false &&
        brokeVm.activeUltimatums[0].canSummitParley === false &&
        brokeVm.activeUltimatums[0].canDefyCrusade === true &&
        brokeVm.activeMissionaries[0].canCounterDebate === false &&
        brokeVm.empires.every((e) => !e.peaceSummit.canConvene && !e.counterCoalition.canForge),
      'Broke Day 18 colony disables paid diplomacy/tribute/missionary CTAs while keeping Defy Crusade open'
    );

    const brokeSnap = JSON.stringify(broke);
    const brokeSummit = executeWave53PeaceSummit(broke, 'cyber_archon_cult');
    const brokeMis = executeWave53CounterMissionary(broke, 'solstice_synod', 'counter_debate');
    const brokeCoal = executeWave53ForgeCounterCoalition(broke, 'ashen_freehold');
    const brokeTrib = executeWave53ResolveUltimatum(broke, 'ult-1', 'pay_tribute');
    const brokeParley = executeWave53ResolveUltimatum(broke, 'ult-1', 'summit_parley');
    check(
      !brokeSummit.ok &&
        brokeSummit.code === 'insufficient_supplies' &&
        !brokeMis.ok &&
        brokeMis.code === 'insufficient_supplies' &&
        !brokeCoal.ok &&
        brokeCoal.code === 'insufficient_supplies' &&
        !brokeTrib.ok &&
        brokeTrib.code === 'insufficient_supplies' &&
        !brokeParley.ok &&
        brokeParley.code === 'insufficient_supplies' &&
        JSON.stringify(broke) === brokeSnap,
      'All paid Rival Geopolitics actions strictly reject shortfalls with 0 deduction & 0 state mutation'
    );

    // 2A. Funded Counter-Missionary Debate
    const preMisSilver = s.resources.silver;
    const preMisBooks = (s.resources as unknown as Record<string, number>).books;
    const misCost = computeCounterMissionaryCost(crisis, 'solstice_synod');
    const misRes = executeWave53CounterMissionary(s, 'solstice_synod', 'counter_debate');
    check(
      misRes.ok === true &&
        s.resources.silver === preMisSilver - (misCost.silver ?? 0) &&
        (s.resources as unknown as Record<string, number>).books ===
          preMisBooks - (misCost.books ?? 0),
      'executeWave53CounterMissionary deducts exact Silver & Knowledge Books'
    );
    check(
      misRes.persistedBytes > 0 &&
        misRes.persistedBytes < RIVAL_GEOPOLITICS_MAX_SAVE_BYTES &&
        utf8Bytes(s.livingExpansion?.rivalGeopolitics) < RIVAL_GEOPOLITICS_MAX_SAVE_BYTES,
      `Counter-Missionary persists compact {v:1,d,p} strictly < 2 KB (${misRes.persistedBytes} B)`
    );
    check(
      Boolean(s.eventHistory?.some((e) => e.title.includes('Missionary Debate'))),
      'Counter-Missionary appends plain-English Chronicle entry'
    );

    // 2B. Funded Counter-Coalition Pact with Ashen Freehold
    const ashenBefore = crisis.empires.find((e) => e.id === 'ashen_freehold')!;
    const coalCost = computeCounterCoalitionCost(ashenBefore);
    const preCoalSilver = s.resources.silver;
    const preCoalSteel = s.resources.steel;
    const coalRes = executeWave53ForgeCounterCoalition(s, 'ashen_freehold');
    check(
      coalRes.ok === true &&
        coalRes.counterCoalitionDeterrenceAfter > 0 &&
        s.resources.silver === preCoalSilver - (coalCost.silver ?? 0) &&
        s.resources.steel === preCoalSteel - (coalCost.steel ?? 0),
      'executeWave53ForgeCounterCoalition deducts exact Silver & Steel and raises deterrence'
    );
    check(
      Boolean(s.eventHistory?.some((e) => e.title.includes('Counter-Coalition Pact'))),
      'Counter-Coalition Pact appends plain-English Chronicle entry'
    );

    // 2C. Funded Peace Summit with Cyber-Archon Cult + immediate cooldown rejection
    const summitCost = computePeaceSummitCost(crisis, 'cyber_archon_cult');
    const preSummitSilver = s.resources.silver;
    const preSummitMeal = s.resources.meal;
    const summitRes = executeWave53PeaceSummit(s, 'cyber_archon_cult');
    check(
      summitRes.ok === true &&
        s.resources.silver === preSummitSilver - (summitCost.silver ?? 0) &&
        s.resources.meal === preSummitMeal - (summitCost.meal ?? 0),
      'executeWave53PeaceSummit deducts exact Silver & Meals and lifts stance'
    );
    const beforeCooldownRetry = JSON.stringify(s);
    const cooldownRetry = executeWave53PeaceSummit(s, 'cyber_archon_cult');
    check(
      !cooldownRetry.ok &&
        cooldownRetry.code === 'summit_cooldown' &&
        JSON.stringify(s) === beforeCooldownRetry,
      'Peace Summit cooldown blocks immediate re-invocation with 0 deduction & 0 mutation'
    );

    // 2D. Crusade Ultimatum Resolution Paths: Pay Tribute, Summit Parley, and Defy Crusade
    // Path 1: Pay Tribute
    const sTrib = makeWave53TestColony(530212, 18);
    sTrib.livingExpansion = {
      rivalGeopolitics: { v: 1, d: 18, p: JSON.parse(serializeRivalGeopolitics(crisis)) },
    };
    const tribRes = executeWave53ResolveUltimatum(sTrib, 'ult-1', 'pay_tribute');
    check(
      tribRes.ok === true &&
        sTrib.resources.silver === 1400 - 185 &&
        sTrib.resources.steel === 420 - 55 &&
        sTrib.resources.meal === 180 - 20 &&
        buildWave53RivalGeopoliticsViewModel(sTrib).activeUltimatums.length === 0,
      'executeWave53ResolveUltimatum(pay_tribute) deducts exact Silver/Steel/Meals and clears ultimatum'
    );

    // Path 2: Summit Parley
    const sParley = makeWave53TestColony(530213, 18);
    sParley.livingExpansion = {
      rivalGeopolitics: { v: 1, d: 18, p: JSON.parse(serializeRivalGeopolitics(crisis)) },
    };
    const parleyRes = executeWave53ResolveUltimatum(sParley, 'ult-1', 'summit_parley');
    check(
      parleyRes.ok === true &&
        sParley.resources.silver === 1400 - 165 &&
        sParley.resources.meal === 180 - 26 &&
        buildWave53RivalGeopoliticsViewModel(sParley).activeUltimatums.length === 0,
      'executeWave53ResolveUltimatum(summit_parley) deducts exact Silver/Meals and averts Crusade'
    );

    // Path 3: Defy Crusade (0 tribute deducted, launches full un-nerfed Crusade Raid alert!)
    const sDefy = makeWave53TestColony(530214, 18);
    sDefy.livingExpansion = {
      rivalGeopolitics: { v: 1, d: 18, p: JSON.parse(serializeRivalGeopolitics(crisis)) },
    };
    const defyRes = executeWave53ResolveUltimatum(sDefy, 'ult-1', 'defy_crusade');
    const postDefyVm = buildWave53RivalGeopoliticsViewModel(sDefy);
    check(
      defyRes.ok === true &&
        sDefy.resources.silver === 1400 &&
        defyRes.raidTriggered !== null &&
        defyRes.raidTriggered.raidStrength === 86 &&
        defyRes.raidTriggered.raiderForceMultiplier >= 1.15 &&
        postDefyVm.activeUltimatums.length === 0 &&
        postDefyVm.activeRaidAlerts.length === 1,
      'executeWave53ResolveUltimatum(defy_crusade) spends 0 tribute and triggers full un-nerfed Crusade Raid alert'
    );
  }

  // =========================================================================
  // 3. Town Memoirs & Festivals Day 1 Locked State & All 3 Storage Formats
  // =========================================================================
  {
    const day1 = makeWave53TestColony(530220, 1);
    const heroId = day1.pawns[0].id;
    const beforeVm = JSON.stringify(day1);
    const vm = buildWave53TownMemoirsViewModel(day1, heroId);
    check(
      JSON.stringify(day1) === beforeVm,
      'Day 1 buildWave53TownMemoirsViewModel performs ZERO mutations'
    );
    check(
      vm.isLiveState === false &&
        vm.day === 1 &&
        vm.minUnlockDay === 8 &&
        vm.unlocked === false &&
        vm.daysUntilUnlock === 7 &&
        Boolean(vm.lockedNotice?.includes('Day 8')),
      'Day 1 Town Memoirs reports unlocked=false and Day 8 countdown notice'
    );
    check(
      vm.selectedMemoir.hasMemoir === false &&
        vm.selectedMemoir.honorsCount === 0 &&
        vm.selectedMemoir.chapters.length === 0 &&
        Boolean(vm.selectedMemoir.emptyNotice?.includes('Day 8')),
      'Day 1 selected colonist memoir displays graceful empty-state fallback'
    );
    check(
      vm.currentSeasonFestival.canHost === false &&
        vm.milestoneCeremonies.length === MILESTONE_CEREMONY_IDS.length &&
        vm.milestoneCeremonies.every((c) => !c.canHost && Boolean(c.disabledReason?.includes('Day 8'))),
      'Day 1 disables seasonal festival and all 3 milestone ceremonies cleanly'
    );

    const beforeDay1Host = JSON.stringify(day1);
    const day1Host = executeWave53HostTownFestival(day1, 'autumn_lantern_parade');
    check(
      !day1Host.ok &&
        day1Host.errorCode === 'locked_day' &&
        day1Host.persistedBytes === 0 &&
        JSON.stringify(day1) === beforeDay1Host,
      'executeWave53HostTownFestival rejects Day 1 with locked_day and ZERO mutation'
    );

    // Verify reading all 3 livingExpansion.townMemoirs formats without mutation
    const seededTown = seedRichTownMemoirs(12, heroId, day1.pawns[0].name);
    const townJson = serializeLivingTownMemoirs(seededTown);
    const formats: Array<[string, unknown]> = [
      ['compact {v:1,d,p} envelope', { v: 1, d: 12, p: JSON.parse(townJson) }],
      ['raw JSON string', townJson],
      ['direct LivingTownMemoirsState object', seededTown],
    ];

    for (const [label, payload] of formats) {
      const s = makeWave53TestColony(530225, 12);
      s.livingExpansion = { townMemoirs: payload };
      const snapBefore = JSON.stringify(s);
      const parsedVm = buildWave53TownMemoirsViewModel(s, heroId);
      check(
        JSON.stringify(s) === snapBefore,
        `buildWave53TownMemoirsViewModel (${label}) performs ZERO mutations`
      );
      check(
        parsedVm.isLiveState === true &&
          parsedVm.unlocked === true &&
          parsedVm.selectedMemoir.hasMemoir === true &&
          parsedVm.selectedMemoir.honorsCount === 3 &&
          parsedVm.selectedMemoir.chapters.length === 3 &&
          parsedVm.memorialEpitaphs.length === 1 &&
          parsedVm.memorialEpitaphs[0].colonistName === 'Gideon Voss',
        `buildWave53TownMemoirsViewModel parses ${label} with memoir chapters & Memorial Hall epitaphs`
      );
    }
  }

  // =========================================================================
  // 4. Town Festivals Paid Action, Shortfall Guards, Wrong-Season & Milestones
  // =========================================================================
  {
    const s = makeWave53TestColony(530230, 12);
    s.season = 'autumn';
    const heroId = s.pawns[0].id;
    const seededTown = seedRichTownMemoirs(12, heroId, s.pawns[0].name);
    s.livingExpansion = {
      townMemoirs: { v: 1, d: 12, p: JSON.parse(serializeLivingTownMemoirs(seededTown)) },
    };

    const vmReady = buildWave53TownMemoirsViewModel(s, heroId);
    check(
      vmReady.currentSeasonFestival.id === 'autumn_lantern_parade' &&
        vmReady.currentSeasonFestival.canHost === true &&
        vmReady.milestoneCeremonies.every((c) => c.canHost === true),
      'Day 12 Autumn colony surfaces Autumn Lantern Parade and all 3 Milestone Ceremonies as affordable'
    );

    // Shortfall guard -> 0 deduction & 0 mutation
    const broke = makeWave53TestColony(530231, 12);
    broke.season = 'autumn';
    broke.resources.meal = 2;
    broke.resources.wood = 4;
    broke.resources.silver = 10;
    const brokeVm = buildWave53TownMemoirsViewModel(broke, heroId);
    check(
      brokeVm.currentSeasonFestival.canHost === false &&
        Boolean(brokeVm.currentSeasonFestival.disabledReason?.startsWith('Need ')),
      'Broke colony disables festival button with exact resource shortfall reason'
    );
    const brokeBefore = JSON.stringify(broke);
    const brokeRes = executeWave53HostTownFestival(broke, 'autumn_lantern_parade');
    check(
      !brokeRes.ok &&
        brokeRes.errorCode === 'insufficient_supplies' &&
        brokeRes.persistedBytes === 0 &&
        JSON.stringify(broke) === brokeBefore,
      'executeWave53HostTownFestival rejects shortfall with 0 deduction & 0 mutation'
    );

    // Wrong season guard -> 0 deduction & 0 mutation
    const beforeWrongSeason = JSON.stringify(s);
    const wrongSeasonRes = executeWave53HostTownFestival(s, 'spring_blossom_fair');
    check(
      !wrongSeasonRes.ok &&
        wrongSeasonRes.errorCode === 'wrong_season' &&
        JSON.stringify(s) === beforeWrongSeason,
      'executeWave53HostTownFestival rejects out-of-season festival with 0 deduction & 0 mutation'
    );

    // Funded Seasonal Grand Festival (Autumn Lantern Parade)
    const autumnCost = TOWN_FESTIVAL_CATALOG.autumn_lantern_parade.cost;
    const preMeal = s.resources.meal;
    const preWood = s.resources.wood;
    const preSilver = s.resources.silver;
    const festRes = executeWave53HostTownFestival(s, 'autumn_lantern_parade');
    check(
      festRes.ok === true &&
        festRes.activeFestival !== null &&
        festRes.activeFestival.id === 'autumn_lantern_parade' &&
        s.resources.meal === preMeal - autumnCost.meal &&
        s.resources.wood === preWood - autumnCost.wood &&
        s.resources.silver === preSilver - autumnCost.silver,
      'executeWave53HostTownFestival deducts exact Meals, Wood, and Silver and starts active festival'
    );
    check(
      festRes.persistedBytes > 0 &&
        festRes.persistedBytes < LIVING_TOWN_MEMOIRS_MAX_SAVE_BYTES &&
        utf8Bytes(s.livingExpansion?.townMemoirs) < LIVING_TOWN_MEMOIRS_MAX_SAVE_BYTES,
      `Town Festival persists compact {v:1,d,p} strictly < 2 KB (${festRes.persistedBytes} B)`
    );
    check(
      Boolean(s.eventHistory?.some((e) => e.title.includes('Autumn Lantern Parade'))),
      'Town Festival appends plain-English Chronicle entry'
    );

    // Same-day duplicate festival strictly blocked
    const beforeSameDay = JSON.stringify(s);
    const sameDayRes = executeWave53HostTownFestival(s, 'grand_wedding_banquet');
    check(
      !sameDayRes.ok &&
        sameDayRes.errorCode === 'festival_already_active' &&
        JSON.stringify(s) === beforeSameDay,
      'Cannot host second festival while one is already active today (0 deduction, 0 mutation)'
    );

    // Next day (Day 13): Milestone Ceremony succeeds with exact deduction
    s.day = 13;
    const wedCost = TOWN_FESTIVAL_CATALOG.grand_wedding_banquet.cost;
    const preWedMeal = s.resources.meal;
    const preWedWood = s.resources.wood;
    const preWedSilver = s.resources.silver;
    const wedRes = executeWave53HostTownFestival(s, 'grand_wedding_banquet', {
      honoreeName: s.pawns[0].name,
    });
    check(
      wedRes.ok === true &&
        s.resources.meal === preWedMeal - wedCost.meal &&
        s.resources.wood === preWedWood - wedCost.wood &&
        s.resources.silver === preWedSilver - wedCost.silver &&
        wedRes.persistedBytes < LIVING_TOWN_MEMOIRS_MAX_SAVE_BYTES,
      'Milestone Ceremony (Grand Wedding Banquet) deducts exact supplies and persists compactly'
    );
  }

  // =========================================================================
  // 5. WorldModal SSR via react-dom/server.browser (Day 1 Locked + Active Crisis)
  // =========================================================================
  {
    // 5A. Day 1 Locked SSR
    const locked = makeWave53TestColony(530240, 1);
    const beforeLocked = JSON.stringify(locked);
    const lockedHtml = renderToStaticMarkup(
      React.createElement(WorldModal, {
        state: locked,
        onClose: () => {},
        onMutate: () => {},
        onPlans: () => {},
        onMigrateEcho: () => {},
      })
    );
    const lockedText = stripTags(lockedHtml);
    check(
      JSON.stringify(locked) === beforeLocked,
      'WorldModal Day 1 SSR performs ZERO state mutation'
    );
    check(
      lockedHtml.includes('data-testid="wave53-rival-geopolitics-panel"') &&
        lockedHtml.includes('data-testid="wave53-geo-locked-notice"'),
      'WorldModal Day 1 SSR renders wave53-rival-geopolitics-panel and locked notice'
    );
    check(
      lockedText.includes('Rival Empire Geopolitics Council unlocks on Day 14'),
      'WorldModal Day 1 SSR displays clear Day 14 unlock copy'
    );
    check(
      !lockedText.includes('NaN') &&
        !FORBIDDEN_NON_ENGLISH_UI.test(lockedText) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(lockedText),
      'WorldModal Day 1 SSR has 0 NaN, 100% English copy, and 0 raw snake_case leaks'
    );

    // 5B. Day 18 Active Geopolitics Crisis SSR (Ultimatum + Missionary + Bloc + Raid Alert)
    const rich = makeWave53TestColony(530245, 18);
    const crisis = seedActiveGeopoliticsCrisis(18);
    crisis.activeRaidAlerts.push({
      id: 'raid-1',
      empireId: 'cyber_archon_cult',
      empireName: RIVAL_EMPIRE_CATALOG.cyber_archon_cult.name,
      triggeredDay: 18,
      raidStrength: 78,
      raiderForceMultiplier: 1.38,
      valorPrestigeReward: 48,
      defied: true,
      reason: 'Colony defied the Crusade Ultimatum and prepared for battle.',
      reasonIndex: 0,
    });
    rich.livingExpansion = {
      rivalGeopolitics: { v: 1, d: 18, p: JSON.parse(serializeRivalGeopolitics(crisis)) },
    };

    const beforeRich = JSON.stringify(rich);
    const richHtml = renderToStaticMarkup(
      React.createElement(WorldModal, {
        state: rich,
        onClose: () => {},
        onMutate: () => {},
        onPlans: () => {},
        onMigrateEcho: () => {},
      })
    );
    const richText = stripTags(richHtml);
    check(JSON.stringify(rich) === beforeRich, 'WorldModal Day 18 Crisis SSR performs ZERO mutation');
    check(
      richHtml.includes('data-testid="wave53-rival-geopolitics-panel"') &&
        richHtml.includes('data-testid="wave53-crusade-alert-badge"') &&
        richHtml.includes('data-testid="wave53-crusade-raids-section"') &&
        richHtml.includes('data-testid="wave53-crusade-ultimatums-section"') &&
        richHtml.includes('data-testid="wave53-ultimatum-tribute-ult-1"') &&
        richHtml.includes('data-testid="wave53-ultimatum-summit-ult-1"') &&
        richHtml.includes('data-testid="wave53-ultimatum-defy-ult-1"') &&
        richHtml.includes('data-testid="wave53-missionary-waves-section"') &&
        richHtml.includes('data-testid="wave53-missionary-debate-solstice_synod"') &&
        richHtml.includes('data-testid="wave53-blocs-section"') &&
        richHtml.includes('data-testid="wave53-rival-empires-roster"'),
      'WorldModal Day 18 Crisis SSR renders all Crusade Ultimatum, Raid Alert, Missionary, Bloc & Empire testids'
    );
    check(
      richText.includes('Iron Crown Dominion') &&
        richText.includes('Solstice Synod') &&
        richText.includes('Ashen Freehold') &&
        richText.includes('Emerald Covenant') &&
        richText.includes('Cyber-Archon Cult') &&
        richText.includes('Pay Tribute') &&
        richText.includes('Summit Parley') &&
        richText.includes('Defy Crusade') &&
        richText.includes('Counter-Debate Scholars') &&
        richText.includes('Peace Summit') &&
        richText.includes('Counter-Coalition'),
      'WorldModal Day 18 Crisis SSR renders all 5 Rival Empires and all Geopolitics CTAs in plain English'
    );
    check(
      !richText.includes('NaN') &&
        !FORBIDDEN_NON_ENGLISH_UI.test(richText) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(richText),
      'WorldModal Day 18 Crisis SSR has 0 NaN, 100% English copy, and 0 raw snake_case leaks'
    );
  }

  // =========================================================================
  // 6. CharacterProfileModal SSR via react-dom/server.browser (Day 1 + Rich Day 12)
  // =========================================================================
  {
    // 6A. Day 1 Locked SSR on Life Story tab
    const locked = makeWave53TestColony(530250, 1);
    const heroId = locked.pawns[0].id;
    const beforeLocked = JSON.stringify(locked);
    const lockedHtml = renderToStaticMarkup(
      React.createElement(CharacterProfileModal, {
        state: locked,
        pawnId: heroId,
        initialTab: 'story',
        onSelectPawn: () => {},
        onLocate: () => {},
        onClose: () => {},
        onMutate: () => {},
      })
    );
    const lockedText = stripTags(lockedHtml);
    check(
      JSON.stringify(locked) === beforeLocked,
      'CharacterProfileModal Day 1 SSR performs ZERO state mutation'
    );
    check(
      lockedHtml.includes('data-testid="wave53-town-memoirs-panel"') &&
        lockedHtml.includes('data-testid="wave53-town-locked-notice"') &&
        lockedHtml.includes('data-testid="wave53-memoir-empty-state"'),
      'CharacterProfileModal Day 1 SSR renders wave53-town-memoirs-panel, locked notice & empty memoir fallback'
    );
    check(
      !lockedText.includes('NaN') &&
        !FORBIDDEN_NON_ENGLISH_UI.test(lockedText) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(lockedText),
      'CharacterProfileModal Day 1 SSR has 0 NaN, 100% English copy, and 0 raw snake_case leaks'
    );

    // 6B. Rich Day 12 SSR (Memoir Chapters + Memorial Hall Epitaphs + Active Festival + 3 Milestones)
    const rich = makeWave53TestColony(530255, 12);
    rich.season = 'autumn';
    const richHeroId = rich.pawns[0].id;
    const town = seedRichTownMemoirs(12, richHeroId, rich.pawns[0].name);
    rich.livingExpansion = {
      townMemoirs: { v: 1, d: 12, p: JSON.parse(serializeLivingTownMemoirs(town)) },
    };
    const hosted = executeWave53HostTownFestival(rich, 'autumn_lantern_parade');
    check(hosted.ok === true, 'Seeded live active Autumn Lantern Parade for CharacterProfileModal SSR');

    const beforeRich = JSON.stringify(rich);
    const richStoryHtml = renderToStaticMarkup(
      React.createElement(CharacterProfileModal, {
        state: rich,
        pawnId: richHeroId,
        initialTab: 'story',
        onSelectPawn: () => {},
        onLocate: () => {},
        onClose: () => {},
        onMutate: () => {},
      })
    );
    const richStoryText = stripTags(richStoryHtml);
    check(
      JSON.stringify(rich) === beforeRich,
      'CharacterProfileModal Day 12 Rich Story SSR performs ZERO state mutation'
    );
    check(
      richStoryHtml.includes('data-testid="wave53-town-memoirs-panel"') &&
        richStoryHtml.includes('data-testid="wave53-colonist-memoir-section"') &&
        richStoryHtml.includes('data-testid="wave53-memoir-chapters-list"') &&
        richStoryHtml.includes('data-testid="wave53-memorial-hall-section"') &&
        richStoryHtml.includes('data-testid="wave53-memorial-epitaph-w53-fallen-1"') &&
        richStoryHtml.includes('data-testid="wave53-active-festival-banner"') &&
        richStoryHtml.includes('data-testid="wave53-town-festivals-section"') &&
        richStoryHtml.includes('data-testid="wave53-milestone-ceremonies-grid"') &&
        richStoryHtml.includes('data-testid="wave53-host-festival-autumn_lantern_parade"') &&
        richStoryHtml.includes('data-testid="wave53-host-festival-grand_wedding_banquet"') &&
        richStoryHtml.includes('data-testid="wave53-host-festival-schoolhouse_graduation_feast"') &&
        richStoryHtml.includes('data-testid="wave53-host-festival-alien_tech_exhibition"'),
      'CharacterProfileModal Day 12 SSR renders Memoirs, Memorial Hall, Active Festival & all 4 Festival CTAs'
    );
    check(
      richStoryText.includes('3 Lifetime Honors') &&
        richStoryText.includes('Masterwork Creation') &&
        richStoryText.includes('Battlefield Valor') &&
        richStoryText.includes('Gideon Voss') &&
        richStoryText.includes('Autumn Lantern Parade') &&
        richStoryText.includes('Grand Wedding Banquet') &&
        richStoryText.includes('Schoolhouse Graduation Feast') &&
        richStoryText.includes('Alien Tech Exhibition'),
      'CharacterProfileModal Day 12 SSR displays Memoir honors, Memorial Hall epitaph & all festivals in plain English'
    );
    check(
      !richStoryText.includes('NaN') &&
        !FORBIDDEN_NON_ENGLISH_UI.test(richStoryText) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(richStoryText),
      'CharacterProfileModal Day 12 Rich Story SSR has 0 NaN, 100% English copy, and 0 raw snake_case leaks'
    );

    // 6C. Default Overview tab SSR includes quick-jump button with 0 mutation
    const overviewHtml = renderToStaticMarkup(
      React.createElement(CharacterProfileModal, {
        state: rich,
        pawnId: richHeroId,
        onSelectPawn: () => {},
        onLocate: () => {},
        onClose: () => {},
        onMutate: () => {},
      })
    );
    const overviewText = stripTags(overviewHtml);
    check(
      JSON.stringify(rich) === beforeRich &&
        overviewHtml.includes('data-testid="wave53-overview-memoir-jump"') &&
        overviewHtml.includes('data-testid="wave53-open-memoirs-tab-btn"') &&
        !overviewText.includes('NaN') &&
        !FORBIDDEN_NON_ENGLISH_UI.test(overviewText) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(overviewText),
      'CharacterProfileModal Overview SSR renders clean Memoirs & Festivals jump banner with 0 mutation & 0 leaks'
    );
  }

  // =========================================================================
  // 7. Static Architecture & Mobile Hygiene Audit
  // =========================================================================
  {
    const worldModalPath = path.resolve(process.cwd(), 'src/components/WorldModal.tsx');
    const profileModalPath = path.resolve(process.cwd(), 'src/components/CharacterProfileModal.tsx');
    const selfTestPath = path.resolve(process.cwd(), 'tests/wave53GeoMemoirsUi.test.ts');

    const worldSrc = fs.readFileSync(worldModalPath, 'utf8');
    const profileSrc = fs.readFileSync(profileModalPath, 'utf8');
    const selfSrc = fs.readFileSync(selfTestPath, 'utf8');

    const forbiddenBridge = ['liveRuntime', 'Bridge'].join('');
    const forbiddenRng = ['Math', '.random('].join('');
    const forbiddenFileUrl = ['fileURL', 'ToPath'].join('');

    // Pure system imports only, 0 runtime bridge imports
    check(
      worldSrc.includes("from '../game/systems/rivalGeopolitics'") &&
        !worldSrc.includes(forbiddenBridge),
      'WorldModal.tsx imports purely from ../game/systems/rivalGeopolitics with 0 runtime bridge references'
    );
    check(
      profileSrc.includes("from '../game/systems/livingTownMemoirs'") &&
        !profileSrc.includes(forbiddenBridge),
      'CharacterProfileModal.tsx imports purely from ../game/systems/livingTownMemoirs with 0 runtime bridge references'
    );
    check(
      !selfSrc.includes(forbiddenFileUrl),
      'tests/wave53GeoMemoirsUi.test.ts uses path.resolve(process.cwd()) exclusively (0 legacy URL helper)'
    );

    // WorldModal Wave 53 logic + JSX hygiene
    const worldLogicStart = worldSrc.indexOf('Wave 53 Track 2: Mobile Rival Empire Geopolitics');
    const worldLogicEnd = worldSrc.indexOf('export const WorldModal', worldLogicStart);
    const worldPanelStart = worldSrc.indexOf('data-testid="wave53-rival-geopolitics-panel"');
    const worldPanelEnd = worldSrc.indexOf('TAB 1: SECTOR MAP', worldPanelStart);
    check(
      worldLogicStart > 0 &&
        worldLogicEnd > worldLogicStart &&
        worldPanelStart > 0 &&
        worldPanelEnd > worldPanelStart,
      'Located Wave 53 Rival Geopolitics logic and JSX sections cleanly in WorldModal.tsx'
    );
    const worldLogic = worldSrc.slice(worldLogicStart, worldLogicEnd);
    const worldPanel = worldSrc.slice(worldPanelStart, worldPanelEnd);
    check(
      !worldLogic.includes(forbiddenRng) && !worldPanel.includes(forbiddenRng),
      'WorldModal.tsx Wave 53 logic and JSX contain 0 Math.random() calls'
    );
    check(
      worldPanel.includes('flex-col sm:flex-row') &&
        worldPanel.includes('min-w-0') &&
        worldPanel.includes('break-words') &&
        worldPanel.includes('grid-cols-1'),
      'wave53-rival-geopolitics-panel enforces mobile responsive flex-col sm:flex-row, min-w-0, break-words & grid-cols-1'
    );
    const worldButtons = extractJsxButtonOpenTags(worldPanel);
    check(
      worldButtons.length >= 7,
      `Audited all interactive buttons in wave53-rival-geopolitics-panel (${worldButtons.length})`
    );
    for (let i = 0; i < worldButtons.length; i += 1) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(worldButtons[i]),
        `wave53-rival-geopolitics-panel button #${i + 1} enforces >= 44px tap target`
      );
      check(
        worldButtons[i].includes('disabled:text-slate-400') &&
          worldButtons[i].includes('disabled:bg-slate-800/80') &&
          worldButtons[i].includes('disabled:border-slate-700/80'),
        `wave53-rival-geopolitics-panel button #${i + 1} enforces accessible disabled:text-slate-400 contrast`
      );
    }

    // CharacterProfileModal Wave 53 logic + JSX hygiene
    const profileLogicStart = profileSrc.indexOf(
      'Wave 53 Track 2: Colonist Life-Story Memoirs, Memorial Hall'
    );
    const profileLogicEnd = profileSrc.indexOf('export const CharacterProfileModal', profileLogicStart);
    const profilePanelStart = profileSrc.indexOf('data-testid="wave53-town-memoirs-panel"');
    const profilePanelEnd = profileSrc.indexOf('export default CharacterProfileModal', profilePanelStart);
    check(
      profileLogicStart > 0 &&
        profileLogicEnd > profileLogicStart &&
        profilePanelStart > 0 &&
        profilePanelEnd > profilePanelStart,
      'Located Wave 53 Town Memoirs logic and JSX sections cleanly in CharacterProfileModal.tsx'
    );
    const profileLogic = profileSrc.slice(profileLogicStart, profileLogicEnd);
    const profilePanel = profileSrc.slice(profilePanelStart, profilePanelEnd);
    check(
      !profileLogic.includes(forbiddenRng) && !profilePanel.includes(forbiddenRng),
      'CharacterProfileModal.tsx Wave 53 logic and JSX contain 0 Math.random() calls'
    );
    check(
      profilePanel.includes('flex-col sm:flex-row') &&
        profilePanel.includes('min-w-0') &&
        profilePanel.includes('break-words') &&
        profilePanel.includes('grid-cols-1'),
      'wave53-town-memoirs-panel enforces mobile responsive flex-col sm:flex-row, min-w-0, break-words & grid-cols-1'
    );
    const profileButtons = extractJsxButtonOpenTags(profilePanel);
    check(
      profileButtons.length >= 2,
      `Audited all interactive buttons in wave53-town-memoirs-panel (${profileButtons.length})`
    );
    for (let i = 0; i < profileButtons.length; i += 1) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(profileButtons[i]),
        `wave53-town-memoirs-panel button #${i + 1} enforces >= 44px tap target`
      );
      check(
        profileButtons[i].includes('disabled:text-slate-400') &&
          profileButtons[i].includes('disabled:bg-slate-800/80') &&
          profileButtons[i].includes('disabled:border-slate-700/80'),
        `wave53-town-memoirs-panel button #${i + 1} enforces accessible disabled:text-slate-400 contrast`
      );
    }

    // 100% English audit on both files (comments stripped)
    const cleanWorld = worldSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    const cleanProfile = profileSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(cleanWorld), 'WorldModal.tsx remains 100% English-only');
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(cleanProfile),
      'CharacterProfileModal.tsx remains 100% English-only'
    );

    // Existing WorldModal panels strictly preserved
    check(
      worldSrc.includes('data-testid="wave50-offworld-colonies-panel"') &&
        worldSrc.includes('data-testid="wave45-maritime-port-panel"') &&
        worldSrc.includes('data-testid="wave38-anomaly-odyssey-panel"') &&
        worldSrc.includes('data-testid="wave35-federation-panel"') &&
        worldSrc.includes('data-testid="black-market-nemesis-panel"'),
      'WorldModal.tsx preserves all Wave 33/35/38/45/50 panels intact'
    );
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 53 Track 2 Mobile Rival Geopolitics Council & Colonist Memoirs / Town Festivals UI verified (${assertions} assertions): pure zero-mutation buildWave53RivalGeopoliticsViewModel & buildWave53TownMemoirsViewModel across Day 1 locked states, all 3 compact/JSON/direct formats, active Crusade Ultimatums / Missionary Waves / Blocs / Counter-Coalition & Colonist Memoirs / Memorial Hall / Seasonal & Milestone Festivals; all 5 paid UI actions with strict shortfall/cooldown/season guards & <2KB {v:1,d,p} persistence; WorldModal & CharacterProfileModal SSR via react-dom/server.browser; >=44px tap targets, flex-col sm:flex-row, disabled:text-slate-400, 100% English, 0 raw snake_case leaks & 0 runtime bridge imports.`,
  };
}

export const runAllTests = runWave53GeoMemoirsUiTests;

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  /wave53GeoMemoirsUi(?:\.test)?\.(?:ts|mjs|js)$/.test(path.resolve(process.argv[1]))
) {
  const res = runWave53GeoMemoirsUiTests();
  console.log(`PASS wave53GeoMemoirsUi (${res.assertions} assertions): ${res.summary}`);
}
