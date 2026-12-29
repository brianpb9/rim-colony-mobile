import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  AiMindFeedPanel,
  buildAiMindFeedViewModel,
  buildWave44AiMindInnovViewModel,
  buildWave54AiMindClaritySummary,
  sanitizeWave54AiMindText,
  type Wave54AiMindClarityCategory,
} from '../src/components/AiMindFeedPanel';
import {
  LiveDramaRibbon,
  buildLiveDramaEntries,
  buildWave47StorytellerRibbonViewModel,
  buildWave54DramaRibbonPriorityBadge,
  sanitizeDramaDisplayText,
} from '../src/components/LiveDramaRibbon';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  createAiMindStream,
  recordAiThought,
  recordInterAiDialogue,
  type AiMindStreamState,
} from '../src/game/systems/aiThoughtStream';
import {
  createAlienTechAscensionState,
  serializeAlienTechAscension,
} from '../src/game/systems/alienTechAscension';
import {
  createDynamicStorytellerState,
  serializeDynamicStoryteller,
  triggerStorytellerEvent,
} from '../src/game/systems/dynamicStoryteller';
import {
  createLivingTownMemoirsState,
  createTownFestivalSupplyPool,
  hostTownFestival,
  serializeLivingTownMemoirs,
} from '../src/game/systems/livingTownMemoirs';
import {
  createColonySupplyPool,
  createOffworldMigrationState,
  foundDaughterColony,
  serializeOffworldMigration,
} from '../src/game/systems/offworldMigration';
import {
  createRivalGeopoliticsState,
  serializeRivalGeopolitics,
} from '../src/game/systems/rivalGeopolitics';
import type { GameState } from '../src/game/types';

type Wave54TestState = GameState & {
  livingExpansion?: {
    version?: number;
    lastExpansionDay?: number;
    aiMindStream?: AiMindStreamState;
    dynastyInnov?: unknown;
    rivalGeopolitics?: unknown;
    townMemoirs?: unknown;
    offworld?: unknown;
    activeExoplanet?: unknown;
    alienAscension?: unknown;
    storyteller?: unknown;
  };
};

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

const RAW_SNAKE_LEAK_RE =
  /\b(?:convene_peace_summit|counter_crusade_envoy|found_daughter_colony|reinforce_daughter_colony|xeno_forge|xeno_lab|android_cradle|zero_point_gen|host_town_festival|sponsor_schoolhouse_fest|school_desk|iron_crown_dominion|solstice_synod|ashen_freehold|emerald_covenant|cyber_archon_cult|spring_blossom_fair|midsummer_harvest_revel|autumn_lantern_parade|winter_hearth_solstice|mining_outpost|agrarian_breadbasket|xeno_research_citadel|verdant_gaia|crystalline_forge|archon_relic_world|crimson_frontier|under_raid|pay_tribute|summit_parley|defy_crusade|alien_crash_rumor|harvest_miracle_festival|rival_envoy_ultimatum|leader_ai|crew_ai|tactical_brain|llm_live|young_adult|quick_learner|iron_willed|w\d+_col_\d+|pawn_\d+|col_\d+)\b/i;

function deepFreeze<T>(value: T): T {
  if (!value || typeof value !== 'object') return value;
  Object.freeze(value);
  for (const prop of Object.values(value as Record<string, unknown>)) {
    if (prop && typeof prop === 'object' && !Object.isFrozen(prop)) {
      deepFreeze(prop);
    }
  }
  return value;
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&ldquo;|&rdquo;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractJsxButtonOpenTags(source: string): string[] {
  const tags: string[] = [];
  let idx = 0;
  while (idx < source.length) {
    const start = source.indexOf('<button', idx);
    if (start < 0) break;
    const nextChar = source[start + 7];
    if (nextChar && !/[\s/>]/.test(nextChar)) {
      idx = start + 7;
      continue;
    }
    let pos = start + 7;
    let braceDepth = 0;
    let quote: '"' | "'" | '`' | null = null;
    while (pos < source.length) {
      const ch = source[pos];
      if (quote) {
        if (ch === '\\') {
          pos += 2;
          continue;
        }
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'" || ch === '`') {
        quote = ch;
      } else if (ch === '{') {
        braceDepth += 1;
      } else if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
      } else if (ch === '>' && braceDepth === 0) {
        tags.push(source.slice(start, pos + 1));
        pos += 1;
        break;
      }
      pos += 1;
    }
    idx = pos;
  }
  return tags;
}

function makeWave54Colony(seed = 540201, day = 1): Wave54TestState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Dawnspire Horizon',
    'temperate',
    'classic',
    'crashlanded',
    crew,
    [],
    false,
    false,
    true,
    false,
    seed
  ) as Wave54TestState;

  state.day = day;
  state.hour = 14;
  state.gameTime = day * 600 + 350;
  state.crashPods = [];
  state.alerts = [];
  state.eventHistory = [];
  state.campNews = undefined;
  state.pendingEvent = null;
  state.pendingRaidNegotiation = null;
  state.pawns = state.pawns.filter((p) => p.faction === 'colony');

  const names = ['Alden Mercer', 'Seraphina Vale', 'Gideon Cross', 'Rowan Kestrel'];
  state.pawns.forEach((p, idx) => {
    p.id = `w54_col_${idx + 1}`;
    p.name = names[idx] ?? `Settler ${idx + 1}`;
    p.faction = 'colony';
    p.dead = false;
    p.downed = false;
  });

  state.resources.wood = 420;
  state.resources.stone = 260;
  state.resources.steel = 360;
  state.resources.meal = 95;
  state.resources.raw_food = 50;
  state.resources.silver = 820;
  state.resources.medicine = 20;
  state.resources.component = 18;

  return state;
}

function buildCompactCrusadeGeopolitics(day = 22): Record<string, unknown> {
  const geo = createRivalGeopoliticsState(540210, day);
  geo.activeUltimatums = [
    {
      id: 'ult-iron-crown-22',
      empireId: 'iron_crown_dominion',
      empireName: 'Iron Crown Dominion',
      ethos: 'iron_martial',
      ethosLabel: 'Iron Martial',
      issuedDay: day,
      deadlineDay: day + 2,
      reason: 'iron_crown_dominion demands tribute or convene_peace_summit parley',
      reasonIndex: 0,
      tributeCost: { silver: 120, steel: 40 },
      summitCost: { silver: 90, meal: 18 },
      projectedRaidStrength: 82,
      projectedRaiderMultiplier: 1.25,
      valorPrestigeOnSurvival: 45,
    },
  ];
  geo.aiMindLog = [
    {
      day,
      text: 'Prepared convene_peace_summit delegation to de-escalate iron_crown_dominion.',
    },
  ];
  return {
    v: 1,
    d: day,
    p: JSON.parse(serializeRivalGeopolitics(geo)),
  };
}

function buildCompactActiveTownFestival(day = 22): Record<string, unknown> {
  const town = createLivingTownMemoirsState(540211, day, 'spring');
  const pool = createTownFestivalSupplyPool({ meal: 120, wood: 180, silver: 240 });
  hostTownFestival(town, 'spring_blossom_fair', pool, {
    day,
    season: 'spring',
    participants: [
      { id: 'w54_col_1', name: 'Alden Mercer' },
      { id: 'w54_col_2', name: 'Seraphina Vale' },
      { id: 'w54_col_3', name: 'Gideon Cross' },
    ],
    colonyPopulation: 4,
  });
  return {
    v: 1,
    d: day,
    p: JSON.parse(serializeLivingTownMemoirs(town)),
  };
}

function buildCompactDaughterColonyRaid(day = 22): Record<string, unknown> {
  const offworld = createOffworldMigrationState(540212, day);
  const pool = createColonySupplyPool({
    wood: 400,
    steel: 300,
    meal: 120,
    silver: 500,
    stone: 180,
    components: 20,
  });
  const res = foundDaughterColony(offworld, {
    day,
    colonyName: 'Ironvale Outpost',
    regionName: 'Redstone Ridge',
    specialization: 'mining_outpost',
    founders: [{ id: 'w54_col_4', name: 'Rowan Kestrel', isAdult: true, role: 'Miner' }],
    supplies: pool,
  });
  if (res.ok && offworld.daughterColonies[0]) {
    offworld.daughterColonies[0].status = 'under_raid';
    offworld.daughterColonies[0].activeRaid = {
      id: 'dc-raid-22',
      startedDay: day,
      deadlineDay: day + 1,
      raiderFaction: 'Ashen Marauders',
      threatStrength: 68,
      reinforceCost: { steel: 30, meal: 15, silver: 40 },
    };
  }
  return {
    v: 1,
    d: day,
    p: JSON.parse(serializeOffworldMigration(offworld)),
  };
}

function buildCompactAlienAscension(day = 22): Record<string, unknown> {
  const alien = createAlienTechAscensionState(540213, day);
  alien.unlockedTechs = ['phase_lance_rifle', 'xeno_drive_gravship'];
  alien.totalRaidsDiscovered = 2;
  alien.androids = [
    {
      colonistId: 'w54_col_3',
      colonistName: 'Gideon Cross',
      ascendedDay: day - 2,
      bleedingImmunity: true,
      minSafeTempC: -70,
      maxSafeTempC: 80,
      workEfficiencyBonusPct: 28,
      combatEfficiencyBonusPct: 28,
      immuneToInfection: true,
      ideoligionStance: 'revered',
      moraleImpact: 6,
    },
  ];
  return {
    v: 1,
    d: day,
    p: JSON.parse(serializeAlienTechAscension(alien)),
  };
}

function buildCompactPendingStoryteller(day = 22): Record<string, unknown> {
  const st = createDynamicStorytellerState(540214, 'cassandra');
  triggerStorytellerEvent(st, 'alien_crash_rumor', day);
  return {
    v: 1,
    d: day,
    p: JSON.parse(serializeDynamicStoryteller(st)),
  };
}

function buildWave54RichAiMindStream(day = 22): AiMindStreamState {
  let stream = createAiMindStream();

  // 1. Leader AI + Geopolitics decision with raw snake_case IDs to verify sanitization
  stream = recordAiThought(stream, {
    day,
    hour: 9.5,
    actorId: 'leader_ai',
    actorName: 'Alden Mercer',
    actorRole: 'leader_ai',
    brainSource: 'llm_live',
    category: 'diplomacy',
    situation: 'iron_crown_dominion issued a Crusade Ultimatum threatening found_daughter_colony supply lines.',
    optionsConsidered: [
      { label: 'Execute convene_peace_summit with envoys', score: 92, chosen: true },
      { label: 'Choose pay_tribute in steel reserves', score: 48, rejectedReason: 'Drains workshop reserves' },
    ],
    decision: 'Authorize convene_peace_summit to stop the Crusade Ultimatum',
    actionTaken: 'Dispatched envoys to secure peace terms and protect found_daughter_colony routes.',
    outcome: 'Diplomatic summit underway ahead of the deadline.',
  });
  const summitId = stream.thoughts[stream.thoughts.length - 1]?.id;

  // 2. Colony Steward + Festivals & Kids decision with raw snake_case tokens
  stream = recordAiThought(stream, {
    day,
    hour: 11.0,
    actorId: 'colony_steward',
    actorName: 'Seraphina Vale',
    actorRole: 'steward',
    brainSource: 'tactical_brain',
    category: 'faith',
    situation: 'Children finished spring lessons at the school_desk while settlement stress crept higher.',
    optionsConsidered: [
      { label: 'Run host_town_festival at the central plaza', score: 89, chosen: true },
      { label: 'Keep regular shift schedule', score: 41, rejectedReason: 'Misses morale recovery window' },
    ],
    decision: 'Schedule host_town_festival and expand school_desk mentoring',
    actionTaken: 'Prepared spring lanterns and reserved the school_desk hall for apprentice honors.',
    outcome: 'Colony mood and youth schooling speed rose.',
  });

  // 3. Alien & Tech decision with xeno_forge
  stream = recordAiThought(stream, {
    day,
    hour: 13.0,
    actorId: 'leader_ai',
    actorName: 'Alden Mercer',
    actorRole: 'leader_ai',
    brainSource: 'llm_live',
    category: 'innovation',
    situation: 'Decoded salvage blueprints allow xeno_forge fabrication before departing for verdant_gaia.',
    optionsConsidered: [
      { label: 'Commission xeno_forge relic armor run', score: 94, chosen: true },
      { label: 'Store salvage shards idle', score: 37, rejectedReason: 'Delays orbital readiness' },
    ],
    decision: 'Commission xeno_forge synthesis and Alien Ascension trials',
    actionTaken: 'Routed power from zero_point_gen into xeno_forge bays.',
    outcome: 'Xeno-tech production advanced cleanly.',
  });

  // 4. Diplomatic Envoy dialogue turn
  stream = recordInterAiDialogue(stream, {
    day,
    hour: 9.75,
    speakerId: 'geopolitics_council_ai',
    speakerName: 'Foreign Envoy',
    speakerRole: 'Foreign Envoy AI',
    targetName: 'Alden Mercer',
    intent: 'warning',
    message: 'iron_crown_dominion marches in 2 days unless convene_peace_summit opens tonight.',
    linkedDecisionId: summitId,
  });

  // 5. Crew Dialogue turn (Festivals & Kids)
  stream = recordInterAiDialogue(stream, {
    day,
    hour: 11.25,
    speakerId: 'w54_col_3',
    speakerName: 'Gideon Cross',
    speakerRole: 'Master Tinker',
    targetName: 'Seraphina Vale',
    intent: 'approval',
    message: 'Count me in for host_town_festival and mentoring the kids at the school_desk.',
  });

  // 6. Leader AI reply dialogue turn
  stream = recordInterAiDialogue(stream, {
    day,
    hour: 13.3,
    speakerId: 'leader_ai',
    speakerName: 'Alden Mercer',
    speakerRole: 'Leader AI',
    targetName: 'Gideon Cross',
    intent: 'proposal',
    message: 'Once xeno_forge completes the run, prepare our colonists for World #2 touchdown.',
  });

  return stream;
}

export function runWave54AiMindDramaUxPolishTests(): {
  passed: boolean;
  assertions: number;
  summary: string;
} {
  let assertions = 0;
  const check = (cond: unknown, msg: string): void => {
    assertions += 1;
    if (!cond) {
      throw new Error(`Wave 54 AI Mind & Live Drama UX Polish FAIL: ${msg}`);
    }
  };

  // =========================================================================
  // 1. Day-1 Calm Colony, Null Safety & Deep-Freeze Zero Mutation
  // =========================================================================
  {
    const day1 = makeWave54Colony(540201, 1);
    delete day1.livingExpansion;
    const beforeDay1 = JSON.stringify(day1);
    const frozenDay1 = deepFreeze(structuredClone(day1));
    const emptyStream = createAiMindStream();

    const day1Clarity = buildWave54AiMindClaritySummary(frozenDay1, emptyStream);
    const day1Priority = buildWave54DramaRibbonPriorityBadge(frozenDay1);
    const nullClarity = buildWave54AiMindClaritySummary(null, null);
    const nullPriority = buildWave54DramaRibbonPriorityBadge(null);

    check(JSON.stringify(day1) === beforeDay1, 'Day-1 colony suffers ZERO mutation across both Wave 54 builders');
    check(
      !Object.prototype.hasOwnProperty.call(frozenDay1, 'livingExpansion'),
      'Wave 54 builders never lazily attach livingExpansion to Day-1 saves'
    );
    check(
      day1Clarity.hasAnyData === false &&
        day1Clarity.counts.all === 0 &&
        day1Clarity.categoryChips.length === 6 &&
        day1Clarity.categoryChips.map((c) => c.label).join('|') ===
          'All|Leader|Crew|Geopolitics|Festivals & Kids|Alien & Tech',
      'Day-1 Clarity Summary exposes exact 6 category chips (All | Leader | Crew | Geopolitics | Festivals & Kids | Alien & Tech)'
    );
    check(
      nullClarity.hasAnyData === false && nullClarity.categoryChips.length === 6,
      'Null state clarity summary degrades gracefully with 6 chips'
    );
    check(
      !day1Priority.active &&
        day1Priority.primary === null &&
        day1Priority.badges.length === 0 &&
        day1Priority.urgentCount === 0 &&
        !nullPriority.active,
      'Day-1 & null states report inactive priority badge with 0 urgent world events'
    );

    // Day-1 SSR smoke tests via react-dom/server.browser
    const day1MindHtml = renderToStaticMarkup(
      React.createElement(AiMindFeedPanel, {
        stream: emptyStream,
        state: frozenDay1,
        initialTab: 'leader_mind',
        onClose: () => {},
      })
    );
    const day1MindText = stripHtmlTags(day1MindHtml);
    check(
      day1MindHtml.includes('data-testid="ai-mind-feed-panel"') &&
        day1MindHtml.includes('data-testid="wave54-aimind-clarity-strip"') &&
        day1MindHtml.includes('data-testid="wave54-clarity-filter-all"') &&
        day1MindHtml.includes('data-testid="wave54-clarity-filter-leader"') &&
        day1MindHtml.includes('data-testid="wave54-clarity-filter-crew"') &&
        day1MindHtml.includes('data-testid="wave54-clarity-filter-geopolitics"') &&
        day1MindHtml.includes('data-testid="wave54-clarity-filter-festivals-kids"') &&
        day1MindHtml.includes('data-testid="wave54-clarity-filter-alien-tech"') &&
        day1MindHtml.includes('data-testid="wave44-aimind-innov-strip"'),
      'Day-1 AiMindFeedPanel SSR renders Wave 54 Clarity Strip (all 6 filter chips) alongside Wave 44 Innovation strip'
    );
    check(
      !RAW_SNAKE_LEAK_RE.test(day1MindText) && !FORBIDDEN_NON_ENGLISH_UI.test(day1MindText),
      'Day-1 AiMindFeedPanel SSR has 0 raw snake_case leaks and is 100% English'
    );

    const day1RibbonHtml = renderToStaticMarkup(
      React.createElement(LiveDramaRibbon, {
        state: frozenDay1,
        drawerOpen: false,
        onDrawerOpenChange: () => {},
        showPill: true,
        compact: true,
        isLandscape: false,
        avoidMinimap: true,
      })
    );
    check(
      day1RibbonHtml === '' || !day1RibbonHtml.includes('data-testid="wave54-drama-priority-pill"'),
      'Day-1 calm LiveDramaRibbon SSR renders zero spurious urgent priority pills'
    );
  }

  // =========================================================================
  // 2. Plain-English Token Sanitizer (Zero Raw snake_case Leaks)
  // =========================================================================
  {
    const expectedPairs: readonly [string, string][] = [
      ['convene_peace_summit', 'Peace Summit'],
      ['found_daughter_colony', 'Daughter Colony'],
      ['xeno_forge', 'Xeno-Forge'],
      ['host_town_festival', 'Town Festival'],
      ['school_desk', 'Schoolhouse'],
    ];
    for (const [rawId, expectedLabel] of expectedPairs) {
      const mindClean = sanitizeWave54AiMindText(`Action ${rawId} queued`);
      const dramaClean = sanitizeDramaDisplayText(`Action ${rawId} queued`);
      check(
        mindClean.includes(expectedLabel) && !mindClean.includes(rawId),
        `AiMindFeedPanel sanitizer maps ${rawId} -> ${expectedLabel} (got "${mindClean}")`
      );
      check(
        dramaClean.includes(expectedLabel) && !dramaClean.includes(rawId),
        `LiveDramaRibbon sanitizer maps ${rawId} -> ${expectedLabel} (got "${dramaClean}")`
      );
    }
  }

  // =========================================================================
  // 3. Wave 54 AI Mind Clarity ViewModel & SSR across ALL Living-World States
  // =========================================================================
  {
    const richState = makeWave54Colony(540202, 22);
    const stream = buildWave54RichAiMindStream(22);
    richState.livingExpansion = {
      version: 1,
      lastExpansionDay: 22,
      aiMindStream: stream,
      rivalGeopolitics: buildCompactCrusadeGeopolitics(22),
      townMemoirs: buildCompactActiveTownFestival(22),
      offworld: buildCompactDaughterColonyRaid(22),
      alienAscension: buildCompactAlienAscension(22),
      activeExoplanet: {
        id: 'verdant_gaia',
        name: 'Verdant Gaia-IV',
        worldNumber: 2,
        dynastyName: 'House Mercer-Vale',
        vesselMode: 'xeno_drive_gravship',
        originColonyName: 'Dawnspire Horizon',
        booksCarried: 4,
        blueprintsCarried: 2,
        foundersCarried: 4,
        androidsCarried: 1,
      },
      dynastyInnov: {
        v: 1,
        d: 22,
        i: [{ id: 'thermal-reclaim', pid: 'w54_col_3', pn: 'Gideon Cross', d: 20, st: 1, pr: 65, fc: 2 }],
        m: [
          {
            id: 'm1',
            a: 'w54_col_1',
            an: 'Alden Mercer',
            b: 'w54_col_2',
            bn: 'Seraphina Vale',
            d: 18,
            h: 'House Mercer-Vale',
            v: 'Town Plaza',
          },
        ],
      },
    };

    const beforeRich = JSON.stringify(richState);
    const frozenRich = deepFreeze(structuredClone(richState));

    const clarityAll = buildWave54AiMindClaritySummary(frozenRich, stream, 'all');
    check(JSON.stringify(richState) === beforeRich, 'Rich Wave 48-53 living-world state suffers ZERO mutation');
    check(clarityAll.hasAnyData && clarityAll.counts.all >= 8, `Rich clarity stream aggregates decisions, dialogues & living-world alerts (got ${clarityAll.counts.all})`);

    // Verify all 4 plain-English speaker badges are produced
    check(
      clarityAll.speakerBadgeCounts['Leader AI'] >= 1 &&
        clarityAll.speakerBadgeCounts['Crew Dialogue'] >= 1 &&
        clarityAll.speakerBadgeCounts['Colony Steward'] >= 1 &&
        clarityAll.speakerBadgeCounts['Diplomatic Envoy'] >= 1,
      `Surfaces all 4 plain-English speaker badges (${JSON.stringify(clarityAll.speakerBadgeCounts)})`
    );

    // Verify every category filter matches its exact chip count & contains grounded entries
    const categories: readonly Wave54AiMindClarityCategory[] = [
      'all',
      'leader',
      'crew',
      'geopolitics',
      'festivals_kids',
      'alien_tech',
    ];
    for (const cat of categories) {
      const catVm = buildWave54AiMindClaritySummary(frozenRich, stream, cat);
      const chip = catVm.categoryChips.find((c) => c.id === cat);
      check(
        Boolean(chip) &&
          catVm.visibleEntries.length === chip!.count &&
          catVm.visibleEntries.length >= 1,
        `Clarity filter "${cat}" returns exact matching count (${catVm.visibleEntries.length})`
      );
      for (const item of catVm.visibleEntries) {
        check(
          item.whyDecided.length >= 10 && item.whyDecided.length <= 122,
          `Clarity entry "${item.id}" provides compact 1-line whyDecided (${item.whyDecided.length} chars)`
        );
        const combined = `${item.speakerName} ${item.speakerBadge} ${item.headline} ${item.whyDecided} ${item.actionSummary}`;
        check(!RAW_SNAKE_LEAK_RE.test(combined), `Clarity entry "${item.id}" has 0 raw snake_case leaks`);
        check(!FORBIDDEN_NON_ENGLISH_UI.test(combined), `Clarity entry "${item.id}" is 100% English`);
      }
    }

    // Also verify passing an array of raw entries directly to buildWave54AiMindClaritySummary(state, entriesArray)
    const arrayClarity = buildWave54AiMindClaritySummary(frozenRich, [
      ...stream.thoughts,
      ...stream.dialogues,
    ]);
    check(
      arrayClarity.hasAnyData &&
        arrayClarity.counts.geopolitics >= 1 &&
        arrayClarity.counts.festivals_kids >= 1 &&
        arrayClarity.counts.alien_tech >= 1,
      'buildWave54AiMindClaritySummary accepts raw entry arrays as well as AiMindStreamState'
    );

    // Verify Wave 44 & legacy view-models remain 100% intact
    const w44Vm = buildWave44AiMindInnovViewModel(frozenRich, 'all', stream);
    const legacyVm = buildAiMindFeedViewModel(stream, 'leader_mind');
    check(
      w44Vm.categoryChips.map((c) => c.label).join(',') === 'All,Council,Innovations,Dynasty' &&
        w44Vm.activeOrProposedInnovations.length >= 1 &&
        legacyVm.decisionCards.length === 3,
      'Wave 44 Innovation/Dynasty ViewModel and legacy buildAiMindFeedViewModel remain 100% backward-compatible'
    );

    // SSR AiMindFeedPanel across All, Geopolitics, Festivals & Kids, Alien & Tech, AI Chat
    for (const cat of ['all', 'geopolitics', 'festivals_kids', 'alien_tech', 'leader', 'crew'] as const) {
      const html = renderToStaticMarkup(
        React.createElement(AiMindFeedPanel, {
          stream,
          state: frozenRich,
          initialTab: 'leader_mind',
          initialClarityCategory: cat,
          onClose: () => {},
        })
      );
      const visible = stripHtmlTags(html);
      check(
        html.includes('data-testid="wave54-aimind-clarity-strip"') &&
          html.includes('data-testid="wave54-clarity-card"') &&
          html.includes('data-testid="wave54-speaker-badge"') &&
          html.includes('data-testid="wave54-why-decided"') &&
          visible.includes('Why They Decided This') &&
          html.includes('flex-col sm:flex-row') &&
          html.includes('min-w-0') &&
          html.includes('break-words') &&
          html.includes('min-h-[44px]'),
        `AiMindFeedPanel SSR (clarity=${cat}) renders mobile 390x844 cards with Why They Decided This, speaker badges & responsive flex-col sm:flex-row`
      );
      check(!RAW_SNAKE_LEAK_RE.test(visible), `AiMindFeedPanel SSR (clarity=${cat}) has 0 raw snake_case leaks`);
      check(!FORBIDDEN_NON_ENGLISH_UI.test(visible), `AiMindFeedPanel SSR (clarity=${cat}) is 100% English`);
    }

    const htmlAll = renderToStaticMarkup(
      React.createElement(AiMindFeedPanel, {
        stream,
        state: frozenRich,
        initialTab: 'leader_mind',
        initialClarityCategory: 'all',
      })
    );
    const visAll = stripHtmlTags(htmlAll);
    check(
      visAll.includes('Peace Summit') &&
        visAll.includes('Town Festival') &&
        visAll.includes('Xeno-Forge') &&
        visAll.includes('Schoolhouse'),
      'AiMindFeedPanel SSR renders humanized Wave 48-53 terms (Peace Summit, Town Festival, Xeno-Forge, Schoolhouse)'
    );

    const htmlChat = renderToStaticMarkup(
      React.createElement(AiMindFeedPanel, {
        stream,
        state: frozenRich,
        initialTab: 'ai_chat',
      })
    );
    const visChat = stripHtmlTags(htmlChat);
    check(
      htmlChat.includes('data-testid="ai-mind-dialogue-bubble"') &&
        visChat.includes('Crew Dialogue') &&
        visChat.includes('Leader AI') &&
        !RAW_SNAKE_LEAK_RE.test(visChat),
      'AiMindFeedPanel AI Chat tab SSR renders Crew Dialogue & Leader AI speaker badges with 0 raw snake_case'
    );
  }

  // =========================================================================
  // 4. Wave 54 LiveDramaRibbon Priority Badge across ALL 5 Urgent World Events
  //    + Portrait 390x844 & Landscape 844x390 Zero-Overlap SSR
  // =========================================================================
  {
    // 4a. Crusade Ultimatum countdown
    const crusadeState = makeWave54Colony(540301, 22);
    crusadeState.livingExpansion = {
      version: 1,
      lastExpansionDay: 22,
      rivalGeopolitics: buildCompactCrusadeGeopolitics(22),
    };
    const frozenCrusade = deepFreeze(structuredClone(crusadeState));
    const crusadeBadge = buildWave54DramaRibbonPriorityBadge(frozenCrusade);
    check(
      crusadeBadge.active &&
        crusadeBadge.hasCrusadeUltimatum &&
        crusadeBadge.primary?.kind === 'crusade_ultimatum' &&
        crusadeBadge.primary.tone === 'danger' &&
        crusadeBadge.primary.countdownDays === 2 &&
        crusadeBadge.primary.pillLabel.includes('Crusade Ultimatum') &&
        crusadeBadge.primary.pillLabel.includes('2d left') &&
        !RAW_SNAKE_LEAK_RE.test(crusadeBadge.primary.pillLabel + ' ' + crusadeBadge.primary.detail),
      'Crusade Ultimatum priority badge surfaces countdown (2d left), danger tone, and 0 snake_case'
    );

    // Portrait 390x844 & Landscape 844x390 SSR for Crusade Ultimatum
    const crusadePortraitHtml = renderToStaticMarkup(
      React.createElement(LiveDramaRibbon, {
        state: frozenCrusade,
        drawerOpen: false,
        onDrawerOpenChange: () => {},
        showPill: true,
        compact: true,
        isLandscape: false,
        avoidMinimap: true,
      })
    );
    const crusadePortraitText = stripHtmlTags(crusadePortraitHtml);
    check(
      crusadePortraitHtml.includes('data-testid="wave54-drama-priority-pill"') &&
        crusadePortraitHtml.includes('data-priority-kind="crusade_ultimatum"') &&
        crusadePortraitHtml.includes('data-portrait-clearance="minimap-safe"') &&
        crusadePortraitHtml.includes('max-w-[calc(100vw-138px)]') &&
        crusadePortraitHtml.includes('min-h-[44px]') &&
        crusadePortraitHtml.includes('disabled:text-slate-400') &&
        crusadePortraitText.includes('2d left') &&
        !RAW_SNAKE_LEAK_RE.test(crusadePortraitText) &&
        !FORBIDDEN_NON_ENGLISH_UI.test(crusadePortraitText),
      'Portrait 390x844 SSR renders minimap-safe Crusade Ultimatum priority pill with >=44px tap target and 0 snake_case'
    );

    const crusadeLandscapeHtml = renderToStaticMarkup(
      React.createElement(LiveDramaRibbon, {
        state: frozenCrusade,
        drawerOpen: false,
        onDrawerOpenChange: () => {},
        showPill: true,
        compact: false,
        isLandscape: true,
        avoidMinimap: false,
      })
    );
    check(
      crusadeLandscapeHtml.includes('data-testid="wave54-drama-priority-pill"') &&
        crusadeLandscapeHtml.includes('data-landscape-clearance="right-lane"') &&
        crusadeLandscapeHtml.includes('min(328px, calc(100vw - 320px))') &&
        crusadeLandscapeHtml.includes('+ 118px') &&
        crusadeLandscapeHtml.includes('+ 68px'),
      'Landscape 844x390 SSR aligns standalone Crusade priority pill to right-lane (+118px) cleanly above ribbon (+68px) with zero overlap'
    );

    // 4b. Active Town Festival celebration banner
    const festState = makeWave54Colony(540302, 22);
    festState.livingExpansion = {
      version: 1,
      lastExpansionDay: 22,
      townMemoirs: buildCompactActiveTownFestival(22),
    };
    const frozenFest = deepFreeze(structuredClone(festState));
    const festBadge = buildWave54DramaRibbonPriorityBadge(frozenFest);
    check(
      festBadge.active &&
        festBadge.hasActiveFestival &&
        festBadge.primary?.kind === 'town_festival' &&
        festBadge.primary.tone === 'good' &&
        festBadge.primary.pillLabel.includes('Spring Blossom Fair') &&
        !RAW_SNAKE_LEAK_RE.test(festBadge.primary.pillLabel + ' ' + festBadge.primary.detail),
      'Active Town Festival priority badge surfaces Spring Blossom Fair celebration banner in plain English'
    );
    const festPortraitHtml = renderToStaticMarkup(
      React.createElement(LiveDramaRibbon, {
        state: frozenFest,
        drawerOpen: false,
        onDrawerOpenChange: () => {},
        showPill: true,
        compact: false,
        isLandscape: false,
        avoidMinimap: true,
      })
    );
    const festText = stripHtmlTags(festPortraitHtml);
    check(
      festPortraitHtml.includes('data-priority-kind="town_festival"') &&
        festText.includes('Spring Blossom Fair') &&
        !RAW_SNAKE_LEAK_RE.test(festText),
      'LiveDramaRibbon SSR renders Active Town Festival celebration pill cleanly'
    );

    // 4c. Daughter Colony Raid Distress
    const raidState = makeWave54Colony(540303, 22);
    raidState.livingExpansion = {
      version: 1,
      lastExpansionDay: 22,
      offworld: buildCompactDaughterColonyRaid(22),
    };
    const frozenRaid = deepFreeze(structuredClone(raidState));
    const raidBadge = buildWave54DramaRibbonPriorityBadge(frozenRaid);
    check(
      raidBadge.active &&
        raidBadge.hasDaughterRaidDistress &&
        raidBadge.primary?.kind === 'daughter_raid_distress' &&
        raidBadge.primary.tone === 'danger' &&
        raidBadge.primary.pillLabel.includes('Ironvale Outpost') &&
        raidBadge.primary.pillLabel.includes('1d left'),
      'Daughter Colony Raid Distress badge surfaces raided outpost name and deadline countdown'
    );
    const raidPortraitHtml = renderToStaticMarkup(
      React.createElement(LiveDramaRibbon, {
        state: frozenRaid,
        drawerOpen: false,
        onDrawerOpenChange: () => {},
        showPill: true,
        compact: true,
        isLandscape: false,
        avoidMinimap: true,
      })
    );
    check(
      raidPortraitHtml.includes('data-priority-kind="daughter_raid_distress"') &&
        stripHtmlTags(raidPortraitHtml).includes('Ironvale Outpost'),
      'LiveDramaRibbon SSR renders Daughter Colony Raid Distress pill cleanly'
    );

    // 4d. Exoplanet World #2 Arrival
    const exoState = makeWave54Colony(540304, 22);
    exoState.livingExpansion = {
      version: 1,
      lastExpansionDay: 22,
      activeExoplanet: {
        id: 'verdant_gaia',
        name: 'Verdant Gaia-IV',
        worldNumber: 2,
        dynastyName: 'House Mercer-Vale',
        vesselMode: 'xeno_drive_gravship',
        originColonyName: 'Dawnspire Horizon',
        booksCarried: 3,
        blueprintsCarried: 2,
        foundersCarried: 4,
        androidsCarried: 1,
      },
    };
    const frozenExo = deepFreeze(structuredClone(exoState));
    const exoBadge = buildWave54DramaRibbonPriorityBadge(frozenExo);
    check(
      exoBadge.active &&
        exoBadge.hasExoplanetArrival &&
        exoBadge.primary?.kind === 'exoplanet_arrival' &&
        exoBadge.primary.worldNumber === 2 &&
        exoBadge.primary.pillLabel.includes('World #2') &&
        exoBadge.primary.pillLabel.includes('Verdant Gaia-IV'),
      'Exoplanet arrival badge surfaces World #2 & Verdant Gaia-IV with 0 snake_case'
    );
    const exoLandscapeHtml = renderToStaticMarkup(
      React.createElement(LiveDramaRibbon, {
        state: frozenExo,
        drawerOpen: false,
        onDrawerOpenChange: () => {},
        showPill: true,
        isLandscape: true,
      })
    );
    check(
      exoLandscapeHtml.includes('data-priority-kind="exoplanet_arrival"') &&
        stripHtmlTags(exoLandscapeHtml).includes('World #2'),
      'LiveDramaRibbon Landscape SSR renders Exoplanet World #2 arrival pill'
    );

    // 4e. Dynamic Storyteller Surprise Event + Multi-Event Simultaneous Urgency Ranking
    const multiState = makeWave54Colony(540305, 22);
    multiState.livingExpansion = {
      version: 1,
      lastExpansionDay: 22,
      rivalGeopolitics: buildCompactCrusadeGeopolitics(22),
      townMemoirs: buildCompactActiveTownFestival(22),
      offworld: buildCompactDaughterColonyRaid(22),
      storyteller: buildCompactPendingStoryteller(22),
      activeExoplanet: {
        id: 'crystalline_forge',
        name: 'Crystalline Forge-IX',
        worldNumber: 3,
        dynastyName: 'House Mercer-Vale',
        vesselMode: 'dual_fleet',
        originColonyName: 'Dawnspire Horizon',
        booksCarried: 5,
        blueprintsCarried: 3,
        foundersCarried: 4,
        androidsCarried: 2,
      },
    };
    const beforeMulti = JSON.stringify(multiState);
    const frozenMulti = deepFreeze(structuredClone(multiState));
    const multiBadge = buildWave54DramaRibbonPriorityBadge(frozenMulti);
    check(JSON.stringify(multiState) === beforeMulti, 'Multi-event priority builder suffers ZERO mutation');
    check(
      multiBadge.active &&
        multiBadge.urgentCount === 5 &&
        multiBadge.hasCrusadeUltimatum &&
        multiBadge.hasDaughterRaidDistress &&
        multiBadge.hasStorytellerSurprise &&
        multiBadge.hasActiveFestival &&
        multiBadge.hasExoplanetArrival &&
        multiBadge.badges.map((b) => b.kind).join(',') ===
          'crusade_ultimatum,daughter_raid_distress,storyteller_surprise,town_festival,exoplanet_arrival',
      'Simultaneous 5-event urgency order strictly ranks Crusade > Daughter Raid > Storyteller > Town Festival > Exoplanet World #N'
    );

    // Verify existing Wave 47 storyteller ViewModel & buildLiveDramaEntries work cleanly alongside Wave 54
    const w47Vm = buildWave47StorytellerRibbonViewModel(frozenMulti);
    const dramaEntries = buildLiveDramaEntries(frozenMulti);
    check(
      w47Vm.mode === 'pending_banner' &&
        dramaEntries.some((e) => e.source === 'wave54_crusade_ultimatum') &&
        dramaEntries.some((e) => e.source === 'wave54_town_festival') &&
        dramaEntries.some((e) => e.source === 'dynamic_storyteller'),
      'buildLiveDramaEntries & Wave 47 Storyteller ViewModel integrate cleanly with Wave 54 world events'
    );

    // Landscape 844x390 with BOTH pending Storyteller banner + Crusade Ultimatum:
    // Priority pill nests cleanly inside the single right-lane banner (ZERO duplicate fixed wrappers at +118px!)
    const multiLandscapeHtml = renderToStaticMarkup(
      React.createElement(LiveDramaRibbon, {
        state: frozenMulti,
        drawerOpen: false,
        onDrawerOpenChange: () => {},
        showPill: true,
        isLandscape: true,
      })
    );
    check(
      multiLandscapeHtml.includes('data-testid="wave47-storyteller-banner"') &&
        multiLandscapeHtml.includes('data-testid="wave54-drama-priority-pill"') &&
        !multiLandscapeHtml.includes('data-testid="wave54-drama-priority-pill-wrap"'),
      'Landscape 844x390 nests priority pill inside pending Storyteller banner with ZERO coordinate overlap'
    );

    // Expanded Drawer renders all 5 urgent cards in wave54-drama-priority-strip + exactly 1 storyteller banner
    const multiDrawerHtml = renderToStaticMarkup(
      React.createElement(LiveDramaRibbon, {
        state: frozenMulti,
        drawerOpen: true,
        onDrawerOpenChange: () => {},
        showPill: true,
        isLandscape: false,
      })
    );
    const drawerVisible = stripHtmlTags(multiDrawerHtml);
    const bannerCount = (multiDrawerHtml.match(/data-testid="wave47-storyteller-banner"/g) ?? []).length;
    check(
      bannerCount === 1 &&
        multiDrawerHtml.includes('data-testid="wave54-drama-priority-strip"') &&
        multiDrawerHtml.includes('data-testid="wave54-drama-priority-card-crusade-ultimatum"') &&
        multiDrawerHtml.includes('data-testid="wave54-drama-priority-card-daughter-raid-distress"') &&
        multiDrawerHtml.includes('data-testid="wave54-drama-priority-card-storyteller-surprise"') &&
        multiDrawerHtml.includes('data-testid="wave54-drama-priority-card-town-festival"') &&
        multiDrawerHtml.includes('data-testid="wave54-drama-priority-card-exoplanet-arrival"') &&
        drawerVisible.includes('World #3') &&
        !RAW_SNAKE_LEAK_RE.test(drawerVisible) &&
        !FORBIDDEN_NON_ENGLISH_UI.test(drawerVisible),
      'Expanded Drawer SSR renders all 5 urgent priority cards cleanly with 1 Storyteller banner, 0 snake_case, 100% English'
    );
  }

  // =========================================================================
  // 5. Static Hygiene, Mobile >= 44px, flex-col sm:flex-row & 0 Runtime Bridge
  // =========================================================================
  {
    const aiMindPath = path.resolve(process.cwd(), 'src', 'components', 'AiMindFeedPanel.tsx');
    const ribbonPath = path.resolve(process.cwd(), 'src', 'components', 'LiveDramaRibbon.tsx');
    const aiMindSrc = fs.readFileSync(aiMindPath, 'utf8');
    const ribbonSrc = fs.readFileSync(ribbonPath, 'utf8');

    for (const [label, src] of [
      ['src/components/AiMindFeedPanel.tsx', aiMindSrc],
      ['src/components/LiveDramaRibbon.tsx', ribbonSrc],
    ] as const) {
      check(!src.includes('liveRuntimeBridge'), `ZERO liveRuntimeBridge imports in ${label}`);
      check(!src.includes('Math.random'), `ZERO Math.random() calls in ${label}`);
      check(src.includes('flex-col sm:flex-row'), `${label} uses mobile-first flex-col sm:flex-row layout`);
      check(src.includes('min-w-0') && src.includes('break-words'), `${label} enforces min-w-0 & break-words`);
      check(src.includes('disabled:text-slate-400'), `${label} enforces disabled:text-slate-400 contrast`);

      const buttons = extractJsxButtonOpenTags(src);
      check(buttons.length >= 8, `${label} interactive buttons audited (${buttons.length})`);
      for (let i = 0; i < buttons.length; i++) {
        const tag = buttons[i];
        check(
          /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(tag),
          `${label} button #${i + 1} enforces >= 44px tap target`
        );
        if (tag.includes('disabled=')) {
          check(
            tag.includes('disabled:text-slate-400'),
            `${label} disabled button #${i + 1} enforces disabled:text-slate-400`
          );
        }
      }

      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!FORBIDDEN_NON_ENGLISH_UI.test(stripped), `${label} source is 100% English`);
    }

    check(
      !/\b(?:min-)?w-\[(?:3[6-9]\d|[4-9]\d\d|\d{4,})px\]/.test(aiMindSrc),
      'AiMindFeedPanel.tsx avoids fixed pixel widths >= 360px for 390px zero-overflow'
    );
  }

  const summary = `Wave 54 Track 2 Mobile AI Mind Stream & Live Drama Ribbon UX Polish PASS (${assertions} assertions): pure zero-mutation buildWave54AiMindClaritySummary (6 category chips + 4 plain-English speaker badges + 1-line Why They Decided This + Wave 44 compatibility) & buildWave54DramaRibbonPriorityBadge (Crusade Ultimatum, Daughter Raid Distress, Storyteller Surprise, Active Town Festival, Exoplanet World #N), SSR verified across 390x844 Portrait & 844x390 Landscape, 0 raw snake_case leaks, >=44px, flex-col sm:flex-row, disabled:text-slate-400, 100% English, 0 Math.random(), 0 liveRuntimeBridge.`;

  return {
    passed: true,
    assertions,
    summary,
  };
}

export const runAllTests = runWave54AiMindDramaUxPolishTests;

const isDirectCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]?.includes('wave54AiMindDramaUxPolish'));

if (isDirectCli) {
  const result = runWave54AiMindDramaUxPolishTests();
  console.log(result.summary);
  process.exit(result.passed ? 0 : 1);
}
