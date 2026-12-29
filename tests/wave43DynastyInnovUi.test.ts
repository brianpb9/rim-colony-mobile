import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  buildWave43DynastyInnovViewModel,
  CivicDynastyTab,
  fundWave43ColonyInnovationAction,
} from '../src/components/CivicDynastyTab';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import type { GameState } from '../src/game/types';

type Wave43TestState = GameState & {
  livingExpansion?: {
    dynastyInnov?: unknown;
  };
};

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

const RAW_SNAKE_LEAK_RE =
  /\b(?:young_adult|quick_learner|geothermal_greenhouse_dome|acoustic_peace_bell|bionic_apprenticeship_guild|solar_night_market|kinetic_rail_pylon|clockwork_postal_automata|iron_willed|w43_col)\b/i;

function stripHtmlTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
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
        braceDepth++;
      } else if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
      } else if (ch === '>' && braceDepth === 0) {
        tags.push(source.slice(start, pos + 1));
        pos++;
        break;
      }
      pos++;
    }
    idx = pos;
  }
  return tags;
}

function makeWave43Colony(seed = 430101, colonistCount = 6): Wave43TestState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Dawnspire Frontier',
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
  ) as Wave43TestState;

  state.day = 18;
  state.hour = 14;
  state.gameTime = 1850;
  state.crashPods = [];
  state.alerts = [];
  state.eventHistory = [];
  state.eventLog = [];
  state.pendingEvent = null;
  state.pendingRaidNegotiation = null;
  state.pawns = state.pawns.filter((p) => p.faction === 'colony').slice(0, colonistCount);

  while (state.pawns.length < colonistCount) {
    const used = new Set(state.pawns.map((p) => p.name));
    state.pawns.push(createColonist(14 + state.pawns.length, 14, state.pawns.length, 'rifle', used));
  }

  const names = [
    'Alden Mercer',
    'Seraphina Vale',
    'Gideon Cross',
    'Rowan Kestrel',
    'Mira Solis',
    'Bram Lind',
  ];

  state.pawns.forEach((p, idx) => {
    p.id = `w43_col_${idx + 1}`;
    p.name = names[idx] ?? `Settler ${idx + 1}`;
    p.faction = 'colony';
    p.dead = false;
    p.downed = false;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.age = 27 + idx;
    p.isYouth = false;
    p.mood = 78;
  });

  Object.assign(state.resources, {
    wood: 240,
    stone: 200,
    steel: 220,
    component: 14,
    silver: 180,
    raw_food: 40,
    meal: 28,
    medicine: 10,
  });

  return state;
}

function attachRichWave43DynastyInnov(state: Wave43TestState): void {
  state.livingExpansion = {
    ...(state.livingExpansion ?? {}),
    dynastyInnov: {
      lastUpdatedDay: state.day,
      marriages: [
        {
          id: 'm_mercer_vale',
          spouseAId: state.pawns[0].id,
          spouseBId: state.pawns[1].id,
          spouseAName: state.pawns[0].name,
          spouseBName: state.pawns[1].name,
          houseName: 'House Mercer-Vale',
          marriedDay: 12,
          childCount: 2,
          harmonyPct: 91,
        },
      ],
      children: [
        {
          id: 'kid_1',
          name: 'Lyra Mercer',
          ageYears: 2,
          stage: 'infant',
          schoolingPct: 10,
          mentorName: state.pawns[1].name,
          inheritedTraits: ['quick_learner'],
        },
        {
          id: 'kid_2',
          name: 'Tovin Mercer',
          ageYears: 8,
          stage: 'child',
          schoolingPct: 48,
          mentorName: state.pawns[2].name,
          inheritedTraits: ['iron_willed', 'Industrious'],
        },
        {
          id: 'kid_3',
          name: 'Cora Kestrel',
          ageYears: 14,
          stage: 'apprentice',
          schoolingPct: 76,
          mentorName: state.pawns[3].name,
          inheritedTraits: ['Sharp Shooter'],
        },
        {
          id: 'kid_4',
          name: 'Doran Solis',
          ageYears: 18,
          stage: 'young_adult',
          schoolingPct: 100,
          mentorName: state.pawns[4].name,
          inheritedTraits: ['Frontier Scholar'],
        },
      ],
      innovations: [
        {
          id: 'geothermal_greenhouse_dome',
          title: 'Geothermal Greenhouse Dome',
          domain: 'agronomy',
          status: 'proposed',
          proposerName: state.pawns[0].name,
          steelCost: 45,
          silverCost: 40,
          componentCost: 2,
          progressPct: 0,
          expectedModifier: '+12% Crop Yield & Frost Shelter',
        },
        {
          id: 'bionic_apprenticeship_guild',
          title: 'Bionic Apprenticeship Guild',
          domain: 'cybernetics',
          status: 'active',
          proposerName: state.pawns[2].name,
          steelCost: 55,
          silverCost: 60,
          componentCost: 3,
          progressPct: 62,
          expectedModifier: '+15% Apprentice Schooling & +8% Craft Speed',
        },
        {
          id: 'solar_night_market',
          title: 'Solar Night Market',
          domain: 'culture',
          status: 'completed',
          proposerName: state.pawns[4].name,
          steelCost: 30,
          silverCost: 45,
          componentCost: 1,
          progressPct: 100,
          expectedModifier: '+10% Trade Goodwill & +6% Evening Joy',
        },
      ],
    },
  };
}

export function runWave43DynastyInnovUiTests(): {
  passed: number;
  failed: number;
  total: number;
  summary: string;
} {
  let passed = 0;
  let failed = 0;
  const failures: string[] = [];

  const check = (cond: boolean, label: string) => {
    if (cond) {
      passed++;
    } else {
      failed++;
      failures.push(label);
      console.error(`  [FAIL] ${label}`);
    }
  };

  // -------------------------------------------------------------------------
  // 1. Pure Zero-Mutation ViewModel Verification (Fresh, Sparse, Fallback, Rich, JSON)
  // -------------------------------------------------------------------------
  {
    const fresh = makeWave43Colony(430101, 6);
    const snapBefore = JSON.stringify(fresh);
    const vm = buildWave43DynastyInnovViewModel(fresh);
    const snapAfter = JSON.stringify(fresh);

    check(snapBefore === snapAfter, 'buildWave43DynastyInnovViewModel performs ZERO mutation on fresh GameState');
    check(!vm.hasLiveData, 'Fresh colony reports hasLiveData=false and uses pure read-only fallback');
    check(vm.innovations.length === 3, 'Fallback exposes 3 canonical proposed Colony Experimental Innovations');
    check(vm.innovations.every((i) => i.status === 'proposed' && i.canFund), 'Fresh wealthy colony can fund fallback proposals');

    // Sparse / minimal state resilience
    const sparse = { day: 1, resources: {}, pawns: [] } as unknown as GameState;
    const sparseBefore = JSON.stringify(sparse);
    const sparseVm = buildWave43DynastyInnovViewModel(sparse);
    check(JSON.stringify(sparse) === sparseBefore, 'buildWave43DynastyInnovViewModel performs ZERO mutation on sparse state');
    check(sparseVm.innovations.every((i) => !i.canFund), 'Sparse state with zero reserves blocks innovation funding cleanly');

    // Pawn-derived fallback (spouse link + youth pawn, no livingExpansion.dynastyInnov)
    const pawnFallback = makeWave43Colony(430102, 6);
    pawnFallback.relationships = {
      [pawnFallback.pawns[0].id]: {
        [pawnFallback.pawns[1].id]: {
          affinity: 88,
          trust: 84,
          romance: 92,
          rivalry: 0,
          status: 'spouse',
          lastTalkDay: 18,
          sharedEvents: 6,
        },
      },
    };
    pawnFallback.pawns[5].age = 15;
    pawnFallback.pawns[5].isYouth = true;
    pawnFallback.pawns[5].trait = 'quick_learner';
    const fbBefore = JSON.stringify(pawnFallback);
    const fbVm = buildWave43DynastyInnovViewModel(pawnFallback);
    check(JSON.stringify(pawnFallback) === fbBefore, 'Pawn-derived dynasty fallback performs ZERO mutation');
    check(fbVm.marriedCoupleCount === 1, 'Fallback detects married couple from pawn spouse relationship');
    check(
      fbVm.childCount === 1 && fbVm.children[0].stageLabel === 'Apprentice' && fbVm.children[0].inheritedTraits.includes('Quick Learner'),
      'Fallback detects Apprentice youth and humanizes inherited trait badge'
    );

    // Rich populated livingExpansion.dynastyInnov
    const rich = makeWave43Colony(430103, 6);
    attachRichWave43DynastyInnov(rich);
    const richBefore = JSON.stringify(rich);
    const richVm = buildWave43DynastyInnovViewModel(rich);
    check(JSON.stringify(rich) === richBefore, 'buildWave43DynastyInnovViewModel performs ZERO mutation on populated livingExpansion.dynastyInnov');
    check(richVm.hasLiveData, 'Rich colony reports hasLiveData=true');
    check(richVm.marriedCoupleCount === 1 && richVm.marriages[0].householdStatus === 'Legacy Household', 'Evaluates married couple and household status accurately');
    check(
      richVm.children.map((c) => c.stageLabel).join(',') === 'Infant,Child,Apprentice,Young Adult',
      'Supports all 4 child growth stages: Infant, Child, Apprentice, Young Adult'
    );
    check(
      richVm.children[0].inheritedTraits[0] === 'Quick Learner' && richVm.children[1].inheritedTraits[0] === 'Iron Willed',
      'Humanizes snake_case inherited trait badges to clean English'
    );
    check(
      richVm.proposedInnovationCount === 1 && richVm.activeInnovationCount === 1 && richVm.completedInnovationCount === 1,
      'Categorizes Proposed, Active R&D, and Completed experimental innovations accurately'
    );

    // JSON-stringified livingExpansion.dynastyInnov support
    const jsonState = makeWave43Colony(430104, 6);
    attachRichWave43DynastyInnov(jsonState);
    jsonState.livingExpansion!.dynastyInnov = JSON.stringify(jsonState.livingExpansion!.dynastyInnov);
    const jsonBefore = JSON.stringify(jsonState);
    const jsonVm = buildWave43DynastyInnovViewModel(jsonState);
    check(JSON.stringify(jsonState) === jsonBefore, 'JSON-stringified dynastyInnov parsing performs ZERO mutation');
    check(jsonVm.marriedCoupleCount === 1 && jsonVm.childCount === 4 && jsonVm.innovations.length === 3, 'Parses JSON-stringified livingExpansion.dynastyInnov payload accurately');
  }

  // -------------------------------------------------------------------------
  // 2. Paid Zero-Freebie fundWave43ColonyInnovationAction & Strict Shortfall Guards
  // -------------------------------------------------------------------------
  {
    const state = makeWave43Colony(430201, 6);
    attachRichWave43DynastyInnov(state);

    // Steel shortfall -> strict zero mutation
    state.resources.steel = 10;
    const beforeSteelShort = JSON.stringify(state);
    const steelShortRes = fundWave43ColonyInnovationAction(state, 'geothermal_greenhouse_dome');
    check(!steelShortRes.ok && steelShortRes.steelSpent === 0 && steelShortRes.silverSpent === 0 && steelShortRes.componentSpent === 0, 'Rejects innovation funding on Steel shortfall (zero freebies)');
    check(JSON.stringify(state) === beforeSteelShort, 'Strict ZERO mutation on Steel shortfall');

    // Silver shortfall -> strict zero mutation
    state.resources.steel = 200;
    state.resources.silver = 15;
    const beforeSilverShort = JSON.stringify(state);
    const silverShortRes = fundWave43ColonyInnovationAction(state, 'geothermal_greenhouse_dome');
    check(!silverShortRes.ok && silverShortRes.silverSpent === 0, 'Rejects innovation funding on Silver shortfall (zero freebies)');
    check(JSON.stringify(state) === beforeSilverShort, 'Strict ZERO mutation on Silver shortfall');

    // Components shortfall -> strict zero mutation
    state.resources.silver = 150;
    state.resources.component = 1;
    const beforeCompShort = JSON.stringify(state);
    const compShortRes = fundWave43ColonyInnovationAction(state, 'geothermal_greenhouse_dome');
    check(!compShortRes.ok && compShortRes.componentSpent === 0, 'Rejects innovation funding on Components shortfall (zero freebies)');
    check(JSON.stringify(state) === beforeCompShort, 'Strict ZERO mutation on Components shortfall');

    // Unknown proposal -> strict zero mutation
    state.resources.component = 10;
    const beforeUnknown = JSON.stringify(state);
    const unknownRes = fundWave43ColonyInnovationAction(state, 'nonexistent_proposal');
    check(!unknownRes.ok && JSON.stringify(state) === beforeUnknown, 'Rejects unknown proposal with strict ZERO mutation');

    // Paid success -> real Steel + Silver + Components debit + Chronicle log
    const res = fundWave43ColonyInnovationAction(state, 'geothermal_greenhouse_dome');
    check(res.ok && res.steelSpent === 45 && res.silverSpent === 40 && res.componentSpent === 2, 'Paid funding deducts exact real 45 Steel, 40 Silver, 2 Components');
    check(
      state.resources.steel === 155 && state.resources.silver === 110 && state.resources.component === 8,
      'Colony stockpile accurately debited after funding innovation'
    );
    check(
      Boolean(res.chronicleEntry && state.eventHistory.length === 1 && state.eventHistory[0].title.includes('Geothermal Greenhouse Dome')),
      'Logs funded Experimental Innovation to Colony Chronicle (eventHistory)'
    );
    check(state.eventLog.length === 1 && state.eventLog[0].includes('Geothermal Greenhouse Dome'), 'Logs funded Experimental Innovation to eventLog');

    const afterVm = buildWave43DynastyInnovViewModel(state);
    const funded = afterVm.innovations.find((i) => i.id === 'geothermal_greenhouse_dome');
    check(Boolean(funded && funded.status === 'active' && funded.progressPct >= 10 && !funded.canFund), 'Funded proposal transitions to Active R&D and disables repeat funding');

    // Double-fund guard -> strict zero mutation
    const beforeDouble = JSON.stringify(state);
    const doubleRes = fundWave43ColonyInnovationAction(state, 'geothermal_greenhouse_dome');
    check(!doubleRes.ok && JSON.stringify(state) === beforeDouble, 'Double-funding an already active innovation is rejected with strict ZERO mutation');

    // Campaign ended guard -> strict zero mutation
    const ended = makeWave43Colony(430202, 6);
    ended.gameOver = true;
    const beforeEnded = JSON.stringify(ended);
    const endedRes = fundWave43ColonyInnovationAction(ended, 'geothermal_greenhouse_dome');
    check(!endedRes.ok && JSON.stringify(ended) === beforeEnded, 'Campaign-ended state rejects funding with strict ZERO mutation');
  }

  // -------------------------------------------------------------------------
  // 3. SSR Render Guard (react-dom/server.browser) & Mobile-First Static Audit
  // -------------------------------------------------------------------------
  {
    const ssrState = makeWave43Colony(430301, 6);
    attachRichWave43DynastyInnov(ssrState);
    const beforeSsr = JSON.stringify(ssrState);
    const html = renderToStaticMarkup(React.createElement(CivicDynastyTab, { s: ssrState }));
    const afterSsr = JSON.stringify(ssrState);
    const visibleText = stripHtmlTags(html);

    check(beforeSsr === afterSsr, 'SSR render of CivicDynastyTab performs ZERO mutation on GameState');
    check(html.includes('data-testid="wave43-dynasty-innov-panel"'), 'SSR renders data-testid="wave43-dynasty-innov-panel"');
    check(html.includes('data-testid="wave43-marriages-section"'), 'SSR renders Married Couples & Households section');
    check(html.includes('data-testid="wave43-children-schooling-section"'), 'SSR renders Children & Apprentices Schooling section');
    check(html.includes('data-testid="wave43-innovation-lab-section"'), 'SSR renders Colony Experimental Innovation Lab section');
    check(visibleText.includes('House Mercer-Vale') && visibleText.includes('Legacy Household'), 'SSR displays married couple house name and household status');
    check(
      visibleText.includes('Infant') &&
        visibleText.includes('Child') &&
        visibleText.includes('Apprentice') &&
        visibleText.includes('Young Adult'),
      'SSR renders all 4 youth growth stage labels'
    );
    check(visibleText.includes('Quick Learner') && visibleText.includes('Iron Willed'), 'SSR renders humanized inherited trait badges');
    check(visibleText.includes('Geothermal Greenhouse Dome') && visibleText.includes('+12% Crop Yield & Frost Shelter'), 'SSR renders Experimental Innovation title and balanced modifier');
    check(visibleText.includes('Fund Lab (45 Steel'), 'SSR renders 1-tap paid Fund Lab button with real cost');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(visibleText), 'SSR visible text is 100% English');
    check(!RAW_SNAKE_LEAK_RE.test(visibleText), 'SSR visible text contains ZERO raw snake_case identifiers');

    // Static mobile-first & hygiene audit on Wave 43 panel in CivicDynastyTab.tsx
    const filePath = path.resolve(process.cwd(), 'src/components/CivicDynastyTab.tsx');
    const source = fs.readFileSync(filePath, 'utf8');
    const w43Start = source.indexOf('data-testid="wave43-dynasty-innov-panel"');
    const w39Start = source.indexOf('data-testid="norland-court-mechs-card"');
    check(w43Start > 0 && w39Start > w43Start, 'Wave 43 panel is cleanly placed before Wave 39 card');

    const w43Block = source.slice(w43Start, w39Start);
    check(w43Block.includes('flex-col sm:flex-row'), 'Wave 43 panel uses mobile-first flex-col sm:flex-row headers');
    const buttons = extractJsxButtonOpenTags(w43Block);
    check(buttons.length >= 3, `Found ${buttons.length} interactive buttons inside Wave 43 panel`);
    check(buttons.every((tag) => /min-h-\[44px\]/.test(tag)), 'Every Wave 43 button enforces min-h-[44px] touch target');
    check(buttons.every((tag) => tag.includes('disabled:text-slate-400')), 'Every Wave 43 button enforces accessible disabled:text-slate-400');
    check(!/\bMath\.random\b/.test(w43Block), 'Wave 43 panel contains ZERO Math.random calls');
    check(!source.includes('liveRuntimeBridge'), 'CivicDynastyTab.tsx maintains ZERO runtime-bridge dependency');
  }

  const total = passed + failed;
  const summary =
    failed === 0
      ? `Wave 43 Dynasty Marriages/Schooling & Experimental Innovation Lab UI: ${passed}/${total} checks passed.`
      : `Wave 43 Dynasty Marriages/Schooling & Experimental Innovation Lab UI: ${passed}/${total} passed, ${failed} failed (${failures.join('; ')})`;

  if (failed > 0) {
    throw new Error(summary);
  }
  return { passed, failed, total, summary };
}

const isDirectCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectCli) {
  const res = runWave43DynastyInnovUiTests();
  console.log(res.summary);
}
