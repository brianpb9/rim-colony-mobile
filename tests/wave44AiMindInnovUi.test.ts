import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  AiMindFeedPanel,
  buildAiMindFeedViewModel,
  buildWave44AiMindInnovViewModel,
} from '../src/components/AiMindFeedPanel';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  createAiMindStream,
  recordAiThought,
  recordInterAiDialogue,
  type AiMindStreamState,
} from '../src/game/systems/aiThoughtStream';
import type { GameState } from '../src/game/types';

type Wave44TestState = GameState & {
  livingExpansion?: {
    dynastyInnov?: unknown;
    aiMindStream?: AiMindStreamState;
  };
};

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

const RAW_SNAKE_LEAK_RE =
  /\b(?:young_adult|quick_learner|geothermal_greenhouse_dome|bionic_apprenticeship_guild|solar_night_market|iron_willed|w43_col_\d+|leader_ai|crew_ai|tactical_brain|llm_live|wood_wall|raw_food|pawn_\d+|col_\d+)\b/i;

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
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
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

function makeWave44TestColony(seed = 440301): Wave44TestState {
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
  ) as Wave44TestState;

  state.day = 18;
  state.hour = 14;
  state.gameTime = 1850;
  state.crashPods = [];
  state.alerts = [];
  state.pendingEvent = null;
  state.pendingRaidNegotiation = null;
  state.pawns = state.pawns.filter((p) => p.faction === 'colony');

  const names = ['Alden Mercer', 'Seraphina Vale', 'Gideon Cross', 'Rowan Kestrel'];
  state.pawns.forEach((p, idx) => {
    p.id = `w43_col_${idx + 1}`;
    p.name = names[idx] ?? `Settler ${idx + 1}`;
    p.faction = 'colony';
    p.dead = false;
    p.downed = false;
  });

  return state;
}

function buildRichWave44Stream(): AiMindStreamState {
  let stream = createAiMindStream();

  stream = recordAiThought(stream, {
    day: 18,
    hour: 10.5,
    actorId: 'leader_ai',
    actorName: 'Alden Mercer',
    actorRole: 'leader_ai',
    brainSource: 'llm_live',
    category: 'defense',
    situation: 'Northern perimeter palisade needs stone reinforcement before winter raids.',
    optionsConsidered: [
      { label: 'Upgrade northern perimeter with stone walls', score: 91, chosen: true },
      { label: 'Defer wall work until next caravan', score: 42, rejectedReason: 'Leaves flank exposed' },
    ],
    decision: 'Fortify northern perimeter with stone masonry',
    actionTaken: 'Assigned masonry crew to upgrade six northern wall segments.',
    outcome: 'Perimeter defense strengthened ahead of dusk.',
  });
  const councilThoughtId = stream.thoughts[stream.thoughts.length - 1]?.id;

  stream = recordAiThought(stream, {
    day: 18,
    hour: 11.25,
    actorId: 'w43_col_3',
    actorName: 'Gideon Cross',
    actorRole: 'specialist',
    brainSource: 'tactical_brain',
    category: 'innovation',
    situation: 'Forge waste heat can stabilize the greenhouse during frost nights.',
    optionsConsidered: [
      { label: 'Fund Geothermal Greenhouse Dome prototype', score: 88, chosen: true },
      { label: 'Burn extra wood in campfires', score: 51, rejectedReason: 'Depletes timber reserves' },
    ],
    decision: 'Advance Geothermal Greenhouse Dome R&D proposal',
    actionTaken: 'Allocated workshop schematics to prototype heat pipes.',
    outcome: 'R&D progress increased.',
  });

  stream = recordAiThought(stream, {
    day: 18,
    hour: 12.0,
    actorId: 'leader_ai',
    actorName: 'Alden Mercer',
    actorRole: 'leader_ai',
    brainSource: 'llm_live',
    category: 'faith',
    situation: 'House Mercer-Vale requested a colony hall ceremony for their wedding and youth schooling.',
    optionsConsidered: [
      { label: 'Host wedding feast and expand apprentice schooling', score: 86, chosen: true },
      { label: 'Postpone family ceremony', score: 34, rejectedReason: 'Lowers colony morale' },
    ],
    decision: 'Approve wedding celebration and apprentice schooling charter',
    actionTaken: 'Reserved the colony hall for the wedding and mentoring lessons.',
    outcome: 'Dynasty morale rose across all households.',
  });

  stream = recordInterAiDialogue(stream, {
    day: 18,
    hour: 10.75,
    speakerId: 'w43_col_2',
    speakerName: 'Seraphina Vale',
    speakerRole: 'Crew Architect',
    targetName: 'Alden Mercer',
    intent: 'objection',
    message: 'Stone blocks are tight; should we reinforce the northern gate first before the east wall?',
    linkedDecisionId: councilThoughtId,
  });

  stream = recordInterAiDialogue(stream, {
    day: 18,
    hour: 10.9,
    speakerId: 'leader_ai',
    speakerName: 'Alden Mercer',
    speakerRole: 'Leader AI',
    targetName: 'Seraphina Vale',
    intent: 'approval',
    message: 'Agreed. Prioritize the northern gate first, then complete the east masonry run tomorrow.',
    linkedDecisionId: councilThoughtId,
  });

  stream = recordInterAiDialogue(stream, {
    day: 18,
    hour: 13.0,
    speakerId: 'w43_col_3',
    speakerName: 'Gideon Cross',
    speakerRole: 'Chief Tinker',
    targetName: 'Alden Mercer',
    intent: 'proposal',
    message: 'Our new innovation prototype for the Bionic Apprenticeship Guild is ready for field trials.',
  });

  stream = recordInterAiDialogue(stream, {
    day: 18,
    hour: 13.5,
    speakerId: 'w43_col_2',
    speakerName: 'Seraphina Vale',
    speakerRole: 'Mentor',
    targetName: 'Alden Mercer',
    intent: 'report',
    message: 'Doran Solis completed final apprentice schooling exams and is ready for graduation.',
  });

  return stream;
}

export function runWave44AiMindInnovUiTests(): {
  passed: number;
  failed: number;
  total: number;
  summary: string;
} {
  let passed = 0;
  let failed = 0;
  const failures: string[] = [];

  const check = (cond: unknown, label: string) => {
    if (cond) {
      passed++;
    } else {
      failed++;
      failures.push(label);
    }
  };

  // =========================================================================
  // 1. Legacy Save & Null Safety + Zero Mutation on Deeply Frozen State
  // =========================================================================
  {
    const nullVm = buildWave44AiMindInnovViewModel(null);
    check(nullVm.activeCategory === 'all', 'null state defaults to all category');
    check(nullVm.counts.all === 0, 'null state has 0 total entries');
    check(nullVm.categoryChips.length === 4, 'null state still exposes all 4 filter chips');
    check(
      nullVm.categoryChips.map((c) => c.label).join(',') === 'All,Council,Innovations,Dynasty',
      'category chips expose exact All / Council / Innovations / Dynasty labels'
    );

    const legacy = makeWave44TestColony(440301);
    delete legacy.livingExpansion;
    const beforeJson = JSON.stringify(legacy);
    const frozenLegacy = deepFreeze(structuredClone(legacy));
    const legacyVm = buildWave44AiMindInnovViewModel(frozenLegacy);
    check(JSON.stringify(legacy) === beforeJson, 'legacy state suffers zero mutation');
    check(
      !Object.prototype.hasOwnProperty.call(frozenLegacy, 'livingExpansion'),
      'does not lazily attach livingExpansion on legacy save'
    );
    check(legacyVm.summary.hasAnyData === false, 'legacy empty save reports hasAnyData=false');
    check(legacyVm.emptyStateMessage.length > 20, 'legacy empty save provides clear English empty state');
  }

  // =========================================================================
  // 2. Compact Wave 43 Bridge Save Format (Zero Runtime-Bridge Import!)
  // =========================================================================
  {
    const compactState = makeWave44TestColony(440302);
    const stream = buildRichWave44Stream();
    compactState.livingExpansion = {
      aiMindStream: stream,
      dynastyInnov: {
        v: 1,
        d: 18,
        lb: 180,
        tw: 1,
        tg: 1,
        tb: 0,
        m: [
          {
            id: 'm1',
            a: 'w43_col_1',
            an: 'Alden Mercer',
            b: 'w43_col_2',
            bn: 'Seraphina Vale',
            d: 14,
            h: 'House Mercer-Vale',
            v: 'Colony Hearth Hall',
          },
        ],
        c: [
          {
            id: 'c1',
            n: 'Doran Solis',
            pa: 'Alden Mercer',
            pb: 'Seraphina Vale',
            bd: 12,
            st: 3,
            sc: 100,
            tr: 'quick_learner',
            m: 'w43_col_2',
            mn: 'Seraphina Vale',
            gd: 17,
          },
          {
            id: 'c2',
            n: 'Cora Kestrel',
            pa: 'Alden Mercer',
            pb: 'Seraphina Vale',
            bd: 15,
            st: 2,
            sc: 74,
            tr: 'iron_willed',
            m: 'w43_col_3',
            mn: 'Gideon Cross',
          },
        ],
        i: [
          {
            id: 'thermal-reclaim',
            pid: 'w43_col_3',
            pn: 'Gideon Cross',
            d: 15,
            st: 1,
            pr: 64,
            fc: 2,
          },
          {
            id: 'hydro-seed-vault',
            pid: 'w43_col_1',
            pn: 'Alden Mercer',
            d: 17,
            st: 0,
            pr: 0,
            fc: 0,
          },
        ],
      },
    };

    const beforeCompact = JSON.stringify(compactState);
    const frozenCompact = deepFreeze(structuredClone(compactState));
    const vmAll = buildWave44AiMindInnovViewModel(frozenCompact, 'all');
    check(JSON.stringify(compactState) === beforeCompact, 'compact state suffers zero mutation');

    check(vmAll.innovations.length === 2, `parses 2 compact bridge innovations (${vmAll.innovations.length})`);
    check(
      vmAll.activeOrProposedInnovations.length === 2,
      'both active and proposed compact innovations are surfaced'
    );
    check(
      vmAll.activeOrProposedInnovations[0].title === 'Thermal Reclaim Loop' &&
        vmAll.activeOrProposedInnovations[0].domain === 'Energy' &&
        vmAll.activeOrProposedInnovations[0].progressPct === 64,
      'compact innovation resolves canonical title, domain, and R&D progress %'
    );
    check(
      vmAll.activeOrProposedInnovations[1].title === 'Hydroponic Seed Vault' &&
        vmAll.activeOrProposedInnovations[1].domain === 'Agriculture' &&
        vmAll.activeOrProposedInnovations[1].status === 'proposed',
      'proposed compact innovation resolves canonical title, domain, and proposed status'
    );
    check(vmAll.summary.weddingCount === 1, 'counts compact wedding ceremony');
    check(vmAll.summary.graduationCount === 1, 'counts compact schooling graduation');
    check(vmAll.summary.schoolingCount === 1, 'counts active apprentice schooling');
    check(
      vmAll.counts.all === vmAll.counts.council + vmAll.counts.innovations + vmAll.counts.dynasty,
      'All count equals sum of Council + Innovations + Dynasty counts'
    );
    check(vmAll.counts.council >= 3, `council debates & decisions counted (${vmAll.counts.council})`);
    check(vmAll.counts.innovations >= 3, `innovation entries counted (${vmAll.counts.innovations})`);
    check(vmAll.counts.dynasty >= 4, `dynasty weddings, graduations & thoughts counted (${vmAll.counts.dynasty})`);

    // Category filter checks
    const vmCouncil = buildWave44AiMindInnovViewModel(frozenCompact, 'council');
    const vmInnov = buildWave44AiMindInnovViewModel(frozenCompact, 'innovations');
    const vmDynasty = buildWave44AiMindInnovViewModel(frozenCompact, 'dynasty');

    check(
      vmCouncil.visibleEntries.length === vmAll.counts.council &&
        vmCouncil.visibleEntries.every((e) => e.category === 'council'),
      'Council filter returns only Council entries matching chip count'
    );
    check(
      vmInnov.visibleEntries.length === vmAll.counts.innovations &&
        vmInnov.visibleEntries.every((e) => e.category === 'innovations'),
      'Innovations filter returns only Innovations entries matching chip count'
    );
    check(
      vmDynasty.visibleEntries.length === vmAll.counts.dynasty &&
        vmDynasty.visibleEntries.every((e) => e.category === 'dynasty'),
      'Dynasty filter returns only Dynasty entries matching chip count'
    );

    // Zero raw snake_case across all compact-derived strings
    const allText = vmAll.allEntries.map((e) => `${e.actorName} ${e.headline} ${e.detail}`).join(' ');
    check(!RAW_SNAKE_LEAK_RE.test(allText), 'compact view-model text has 0 raw snake_case tokens');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(allText), 'compact view-model text is 100% English');
  }

  // =========================================================================
  // 3. Rich Payload + Snake-Case Sanitization + SSR via react-dom/server.browser
  // =========================================================================
  {
    const richState = makeWave44TestColony(440303);
    const stream = buildRichWave44Stream();
    richState.livingExpansion = {
      aiMindStream: stream,
      dynastyInnov: {
        marriages: [
          {
            id: 'm_mercer_vale',
            spouseAId: 'w43_col_1',
            spouseBId: 'w43_col_2',
            spouseAName: 'Alden Mercer',
            spouseBName: 'Seraphina Vale',
            houseName: 'House Mercer-Vale',
            marriedDay: 14,
          },
        ],
        children: [
          {
            id: 'kid_grad',
            name: 'Doran Solis',
            stage: 'young_adult',
            schoolingPct: 100,
            mentorName: 'Seraphina Vale',
            inheritedTraits: ['quick_learner', 'iron_willed'],
            graduatedDay: 17,
          },
        ],
        innovations: [
          {
            id: 'geothermal_greenhouse_dome',
            title: 'Geothermal Greenhouse Dome',
            domain: 'agronomy',
            status: 'proposed',
            proposerId: 'w43_col_1',
            progressPct: 12,
            expectedModifier: '+12% Crop Yield & Frost Shelter',
          },
          {
            id: 'bionic_apprenticeship_guild',
            title: 'Bionic Apprenticeship Guild',
            domain: 'cybernetics',
            status: 'active',
            proposerName: 'Gideon Cross',
            progressPct: 68,
            expectedModifier: '+15% Apprentice Schooling & +8% Craft Speed',
          },
          {
            id: 'solar_night_market',
            title: 'Solar Night Market',
            domain: 'culture',
            status: 'completed',
            proposerName: 'Rowan Kestrel',
            progressPct: 100,
            expectedModifier: '+10% Trade Goodwill',
          },
        ],
      },
    };

    const frozenRich = deepFreeze(structuredClone(richState));
    const richVm = buildWave44AiMindInnovViewModel(frozenRich, 'all');
    check(
      richVm.activeOrProposedInnovations.length === 2 && richVm.summary.completedInnovationsCount === 1,
      'rich payload separates active/proposed innovations (2) from completed (1)'
    );

    // SSR renders across All, Innovations, Dynasty, Council
    const htmlAll = renderToStaticMarkup(
      React.createElement(AiMindFeedPanel, {
        stream,
        state: frozenRich,
        initialTab: 'leader_mind',
        initialInnovCategory: 'all',
        onClose: () => {},
      })
    );
    check(htmlAll.includes('data-testid="ai-mind-feed-panel"'), 'SSR preserves root ai-mind-feed-panel');
    check(htmlAll.includes('data-testid="wave44-aimind-innov-strip"'), 'SSR renders wave44-aimind-innov-strip');
    check(htmlAll.includes('data-testid="wave44-innov-filter-all"'), 'SSR renders All filter chip');
    check(htmlAll.includes('data-testid="wave44-innov-filter-council"'), 'SSR renders Council filter chip');
    check(htmlAll.includes('data-testid="wave44-innov-filter-innovations"'), 'SSR renders Innovations filter chip');
    check(htmlAll.includes('data-testid="wave44-innov-filter-dynasty"'), 'SSR renders Dynasty filter chip');
    check(htmlAll.includes('data-testid="wave44-innov-cards"'), 'SSR renders active/proposed innovation cards container');
    check(htmlAll.includes('data-testid="wave44-innov-card"'), 'SSR renders individual innovation card');
    check(htmlAll.includes('Geothermal Greenhouse Dome'), 'SSR displays proposed innovation title');
    check(htmlAll.includes('Bionic Apprenticeship Guild'), 'SSR displays active innovation title');
    check(htmlAll.includes('68% R&amp;D'), 'SSR displays R&D progress percentage');
    check(htmlAll.includes('data-testid="wave44-innov-stream-entry"'), 'SSR renders innovation/dynasty/council entries');

    const visibleAll = stripHtmlTags(htmlAll);
    check(!RAW_SNAKE_LEAK_RE.test(visibleAll), 'SSR All view has 0 raw snake_case tokens');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(visibleAll), 'SSR All view is 100% English');

    const htmlDynasty = renderToStaticMarkup(
      React.createElement(AiMindFeedPanel, {
        stream,
        state: frozenRich,
        initialInnovCategory: 'dynasty',
      })
    );
    check(htmlDynasty.includes('data-testid="wave44-aimind-innov-strip"'), 'SSR Dynasty filter renders strip');
    check(!htmlDynasty.includes('data-testid="wave44-innov-cards"'), 'SSR Dynasty filter hides innovation cards');
    check(
      htmlDynasty.includes('House Mercer-Vale') || htmlDynasty.includes('Doran Solis'),
      'SSR Dynasty filter surfaces weddings and graduations'
    );
    const visibleDynasty = stripHtmlTags(htmlDynasty);
    check(!RAW_SNAKE_LEAK_RE.test(visibleDynasty), 'SSR Dynasty view has 0 raw snake_case tokens');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(visibleDynasty), 'SSR Dynasty view is 100% English');

    const htmlCouncil = renderToStaticMarkup(
      React.createElement(AiMindFeedPanel, {
        stream,
        state: frozenRich,
        initialInnovCategory: 'council',
      })
    );
    check(htmlCouncil.includes('data-testid="wave44-aimind-innov-strip"'), 'SSR Council filter renders strip');
    check(!htmlCouncil.includes('data-testid="wave44-innov-cards"'), 'SSR Council filter hides innovation cards');
    check(htmlCouncil.includes('Seraphina Vale'), 'SSR Council filter surfaces Leader/Crew debates');

    // Backwards-compatible render without `state` prop (stream only)
    const htmlStreamOnly = renderToStaticMarkup(
      React.createElement(AiMindFeedPanel, {
        stream,
        initialTab: 'leader_mind',
      })
    );
    check(
      htmlStreamOnly.includes('data-testid="ai-mind-feed-panel"') &&
        htmlStreamOnly.includes('data-testid="wave44-aimind-innov-strip"'),
      'SSR backwards-compatible stream-only render succeeds with both panel and Wave 44 strip'
    );
    const legacyFeedVm = buildAiMindFeedViewModel(stream, 'leader_mind');
    check(legacyFeedVm.decisionCards.length >= 3, 'existing buildAiMindFeedViewModel remains intact');
  }

  // =========================================================================
  // 4. Static Hygiene & Mobile >= 44px Audit on AiMindFeedPanel.tsx
  // =========================================================================
  {
    const panelPath = path.resolve(process.cwd(), 'src', 'components', 'AiMindFeedPanel.tsx');
    const panelSrc = fs.readFileSync(panelPath, 'utf8');

    check(!panelSrc.includes('liveRuntimeBridge'), 'ZERO runtime-bridge imports in AiMindFeedPanel.tsx');
    check(!panelSrc.includes('Math.random'), 'ZERO Math.random() calls in AiMindFeedPanel.tsx');
    check(panelSrc.includes('data-testid="wave44-aimind-innov-strip"'), 'contains wave44-aimind-innov-strip testid');
    check(panelSrc.includes('flex-col sm:flex-row'), 'uses mobile-first flex-col sm:flex-row layout');
    check(panelSrc.includes('disabled:text-slate-400'), 'enforces disabled:text-slate-400');
    check(
      !/\b(?:min-)?w-\[(?:3[6-9]\d|[4-9]\d\d|\d{4,})px\]/.test(panelSrc),
      'avoids fixed pixel widths >= 360px for 390px zero-overflow'
    );

    const buttons = extractJsxButtonOpenTags(panelSrc);
    check(buttons.length >= 7, `audited all buttons in AiMindFeedPanel.tsx (${buttons.length})`);
    for (let i = 0; i < buttons.length; i++) {
      const btn = buttons[i];
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(btn),
        `button #${i + 1} enforces >= 44px tap height`
      );
      if (btn.includes('disabled=')) {
        check(
          btn.includes('disabled:text-slate-400'),
          `disabled button #${i + 1} enforces disabled:text-slate-400`
        );
      }
    }

    const strippedSrc = panelSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(strippedSrc), 'AiMindFeedPanel.tsx source is 100% English');
  }

  const total = passed + failed;
  const summary =
    failed === 0
      ? `Wave 44 AI Mind Innovation & Dynasty Debate UI PASS (${passed}/${total} assertions): pure zero-mutation buildWave44AiMindInnovViewModel, All/Council/Innovations/Dynasty filters + counts, compact & rich dynastyInnov support, SSR via react-dom/server.browser, mobile >=44px & flex-col sm:flex-row, 0 runtime-bridge imports, 0 snake_case leaks.`
      : `Wave 44 AI Mind Innovation & Dynasty Debate UI FAIL (${passed}/${total} passed, ${failed} failed): ${failures.join(' | ')}`;

  if (failed > 0) {
    throw new Error(summary);
  }

  return { passed, failed, total, summary };
}

const isDirectCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] != null &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectCli) {
  const result = runWave44AiMindInnovUiTests();
  console.log(result.summary);
}
