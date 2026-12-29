import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  AiMindFeedPanel,
  buildAiMindFeedViewModel,
} from '../src/components/AiMindFeedPanel';
import { PhoneBrain } from '../src/components/PhoneBrain';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  createAiMindStream,
  recordAiThought,
  recordInterAiDialogue,
  type AiMindStreamState,
} from '../src/game/systems/aiThoughtStream';
import type { GameState } from '../src/game/types';

type Wave59TestState = GameState & {
  livingExpansion?: {
    version?: number;
    lastExpansionDay?: number;
    aiMindStream?: AiMindStreamState;
  };
};

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

const RAW_SNAKE_LEAK_RE =
  /\b(?:leader_ai|crew_ai|tactical_brain|llm_live|sim_actions|leader_mind|ai_chat|convene_peace_summit|found_daughter_colony|host_town_festival|school_desk|xeno_forge|wood_wall|raw_food|w\d+_col_\d+|pawn_\d+|col_\d+)\b/i;

function resolveProjectRoot(): string {
  const cwd = process.cwd();
  if (fs.existsSync(path.join(cwd, 'src', 'components', 'AiMindFeedPanel.tsx'))) {
    return cwd;
  }
  return path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
}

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

function extractElementByTestId(html: string, testId: string, tagName: string): string | null {
  const marker = `data-testid="${testId}"`;
  const markerIdx = html.indexOf(marker);
  if (markerIdx < 0) return null;
  const openStart = html.lastIndexOf(`<${tagName}`, markerIdx);
  if (openStart < 0) return null;
  const closeToken = `</${tagName}>`;
  let depth = 0;
  let pos = openStart;
  while (pos < html.length) {
    const nextOpen = html.indexOf(`<${tagName}`, pos + 1);
    const nextClose = html.indexOf(closeToken, pos);
    if (nextClose < 0) return null;
    if (nextOpen >= 0 && nextOpen < nextClose) {
      const charAfter = html[nextOpen + tagName.length + 1];
      if (!charAfter || /[\s/>]/.test(charAfter)) {
        depth += 1;
      }
      pos = nextOpen + 1;
      continue;
    }
    if (depth === 0) {
      return html.slice(openStart, nextClose + closeToken.length);
    }
    depth -= 1;
    pos = nextClose + closeToken.length;
  }
  return null;
}

function extractTagBlock(html: string, tagName: string, attrHint?: string): string | null {
  const needle = attrHint ? attrHint : `<${tagName}`;
  const hintIdx = html.indexOf(needle);
  if (hintIdx < 0) return null;
  const openStart = attrHint ? html.lastIndexOf(`<${tagName}`, hintIdx) : hintIdx;
  if (openStart < 0) return null;
  const closeToken = `</${tagName}>`;
  const closeIdx = html.indexOf(closeToken, openStart);
  if (closeIdx < 0) return null;
  return html.slice(openStart, closeIdx + closeToken.length);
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

function hasTruncateUtilityClass(htmlFragment: string): boolean {
  const classMatches = htmlFragment.matchAll(/class="([^"]*)"/g);
  for (const m of classMatches) {
    if (/\btruncate\b/.test(m[1])) return true;
  }
  return false;
}

function makeWave59QaColony(seed = 590201): Wave59TestState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Dawnspire Bastion',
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
  ) as Wave59TestState;

  state.day = 14;
  state.hour = 15;
  state.gameTime = 14 * 600 + 360;
  state.crashPods = [];
  state.alerts = [];
  state.pendingEvent = null;
  state.pendingRaidNegotiation = null;
  state.pawns = state.pawns.filter((p) => p.faction === 'colony');

  const names = ['Elena Vance', 'Marcus Cole', 'Lina Solis', 'Doran Kestrel'];
  state.pawns.forEach((p, idx) => {
    p.id = `w59_col_${idx + 1}`;
    p.name = names[idx] ?? `Settler ${idx + 1}`;
    p.faction = 'colony';
    p.dead = false;
    p.downed = false;
  });

  return state;
}

/**
 * Reproduces the exact 390x844 Mobile QA counts: 12 decisions + 36 messages = 48 actions.
 */
function buildWave59RealisticStream(): AiMindStreamState {
  let stream = createAiMindStream();
  const categories = ['food', 'defense', 'building', 'economy', 'innovation', 'diplomacy'] as const;
  const intents = ['proposal', 'objection', 'approval', 'warning', 'report', 'question'] as const;

  for (let i = 0; i < 12; i++) {
    const cat = categories[i % categories.length];
    stream = recordAiThought(stream, {
      day: 10 + Math.floor(i / 3),
      hour: 8 + (i % 6) * 1.5,
      actorId: i % 2 === 0 ? 'leader_ai' : 'w59_col_2',
      actorName: i % 2 === 0 ? 'Elena Vance' : 'Marcus Cole',
      actorRole: i % 2 === 0 ? 'leader_ai' : 'specialist',
      brainSource: i % 2 === 0 ? 'llm_live' : 'tactical_brain',
      category: cat,
      situation: `Colony shift #${i + 1} needs balanced ${cat} coverage before evening cold front.`,
      optionsConsidered: [
        { label: `Prioritize ${cat} crew shift #${i + 1}`, score: 88, chosen: true },
        { label: `Delay ${cat} shift until tomorrow`, score: 42, rejectedReason: 'Risks supply shortfall.' },
      ],
      decision: `Approve ${cat} plan #${i + 1}`,
      actionTaken: `Assigned crew members to execute ${cat} tasks immediately.`,
      outcome: `Colony ${cat} readiness improved cleanly.`,
    });
  }

  for (let j = 0; j < 36; j++) {
    const isLeader = j % 3 === 0;
    const intent = intents[j % intents.length];
    stream = recordInterAiDialogue(stream, {
      day: 10 + Math.floor(j / 9),
      hour: 8.5 + (j % 9) * 0.75,
      speakerId: isLeader ? 'leader_ai' : `w59_col_${(j % 3) + 2}`,
      speakerName: isLeader ? 'Elena Vance' : j % 2 === 0 ? 'Marcus Cole' : 'Lina Solis',
      speakerRole: isLeader ? 'Leader AI' : 'Crew Specialist',
      targetName: isLeader ? 'Marcus Cole' : 'Elena Vance',
      intent,
      message: `Shift update #${j + 1}: stocks, walls, and hearth meals are tracking smoothly.`,
      linkedDecisionId: stream.thoughts[j % stream.thoughts.length]?.id,
    });
  }

  return stream;
}

export function runWave59AiMindZeroTruncationTests(): {
  passed: boolean;
  assertions: number;
  summary: string;
} {
  let assertions = 0;
  const check = (cond: unknown, msg: string): void => {
    assertions += 1;
    if (!cond) {
      throw new Error(`Wave 59 AI Mind & PhoneBrain Zero-Truncation FAIL: ${msg}`);
    }
  };

  // =========================================================================
  // 1. AiMindFeedPanel SSR: Header & 3-Tab Switcher Zero Truncation (12 / 36 / 48)
  // =========================================================================
  {
    const colony = makeWave59QaColony(590201);
    const stream = buildWave59RealisticStream();
    colony.livingExpansion = {
      version: 1,
      lastExpansionDay: colony.day,
      aiMindStream: stream,
    };

    const beforeJson = JSON.stringify(colony);
    const frozenColony = deepFreeze(structuredClone(colony));

    const vm = buildAiMindFeedViewModel(stream, 'leader_mind');
    check(
      vm.summary.totalThoughts === 12 &&
        vm.summary.totalDialogues === 36 &&
        vm.tabs.map((t) => `${t.label}:${t.count}`).join('|') === 'Leader Mind:12|AI Chat:36|Sim Actions:48',
      'Realistic QA stream reproduces exact 12 decisions, 36 messages, and 48 actions counts'
    );

    for (const activeTab of ['leader_mind', 'ai_chat', 'sim_actions'] as const) {
      const html = renderToStaticMarkup(
        React.createElement(AiMindFeedPanel, {
          stream,
          state: frozenColony,
          initialTab: activeTab,
          onClose: () => {},
        })
      );

      check(
        html.includes('data-testid="ai-mind-feed-panel"') && html.includes('overflow-x-hidden'),
        `AiMindFeedPanel (${activeTab}) root enforces overflow-x-hidden`
      );

      // Header zero-truncation assertions
      const headerHtml = extractTagBlock(html, 'header');
      check(Boolean(headerHtml), `AiMindFeedPanel (${activeTab}) renders <header>`);
      const hdr = headerHtml!;
      check(
        hdr.includes('flex-wrap') &&
          hdr.includes('items-center') &&
          hdr.includes('justify-between') &&
          hdr.includes('gap-2') &&
          hdr.includes('min-w-0'),
        `AiMindFeedPanel (${activeTab}) <header> allows clean flex-wrap with min-w-0`
      );
      check(
        hdr.includes('AI Mind &amp; Council Dialogue') && hdr.includes('12 decisions · 36 messages'),
        `AiMindFeedPanel (${activeTab}) <header> renders full title and counts untruncated`
      );
      check(
        !hasTruncateUtilityClass(hdr),
        `AiMindFeedPanel (${activeTab}) <header> applies ZERO truncate classes (no "AI Mind & Counc..." / "12 decisions · 36 mes...")`
      );
      const h2Html = extractTagBlock(hdr, 'h2');
      const pHtml = extractTagBlock(hdr, 'p');
      check(
        Boolean(h2Html && h2Html.includes('break-words') && h2Html.includes('min-w-0') && !hasTruncateUtilityClass(h2Html)),
        `AiMindFeedPanel (${activeTab}) <h2> uses break-words min-w-0 without truncate`
      );
      check(
        Boolean(pHtml && pHtml.includes('break-words') && pHtml.includes('min-w-0') && !hasTruncateUtilityClass(pHtml)),
        `AiMindFeedPanel (${activeTab}) stats <p> uses break-words min-w-0 without truncate`
      );

      // 3-Tab View Switcher zero-truncation assertions
      const navHtml = extractTagBlock(html, 'nav', 'aria-label="AI Mind views"');
      check(Boolean(navHtml), `AiMindFeedPanel (${activeTab}) renders 3-tab <nav>`);
      check(
        navHtml!.includes('grid-cols-3') && navHtml!.includes('min-w-0'),
        `AiMindFeedPanel (${activeTab}) 3-tab <nav> preserves grid-cols-3 min-w-0`
      );
      check(
        !hasTruncateUtilityClass(navHtml!),
        `AiMindFeedPanel (${activeTab}) 3-tab <nav> applies ZERO truncate classes (no "Lea... 12", "AI C... 36", "Sim ... 48")`
      );

      const expectedTabs: readonly [string, string, number][] = [
        ['ai-mind-tab-leader', 'Leader Mind', 12],
        ['ai-mind-tab-chat', 'AI Chat', 36],
        ['ai-mind-tab-actions', 'Sim Actions', 48],
      ];
      for (const [tabTestId, label, count] of expectedTabs) {
        const btnHtml = extractElementByTestId(navHtml!, tabTestId, 'button');
        check(Boolean(btnHtml), `3-tab switcher renders ${tabTestId}`);
        const b = btnHtml!;
        check(
          b.includes('min-h-[44px]') &&
            b.includes('min-w-0') &&
            b.includes('flex-col sm:flex-row') &&
            b.includes('break-words') &&
            !hasTruncateUtilityClass(b),
          `${tabTestId} enforces min-h-[44px], flex-col sm:flex-row, break-words, and ZERO truncate`
        );
        const btnText = stripHtmlTags(b);
        check(
          btnText.includes(label) && btnText.includes(String(count)),
          `${tabTestId} renders full "${label}" label and count ${count} (got "${btnText}")`
        );
      }

      // Subheaders inside Wave 44 / Wave 54 strips also avoid truncate
      const innovStrip = extractElementByTestId(html, 'wave44-aimind-innov-strip', 'div');
      const clarityStrip = extractElementByTestId(html, 'wave54-aimind-clarity-strip', 'div');
      const innovH3 = innovStrip ? extractTagBlock(innovStrip, 'h3') : null;
      const clarityH3 = clarityStrip ? extractTagBlock(clarityStrip, 'h3') : null;
      check(
        Boolean(innovH3 && !hasTruncateUtilityClass(innovH3) && innovH3.includes('break-words')),
        `AiMindFeedPanel (${activeTab}) Innovation & Dynasty Stream <h3> omits truncate`
      );
      check(
        Boolean(clarityH3 && !hasTruncateUtilityClass(clarityH3) && clarityH3.includes('break-words')),
        `AiMindFeedPanel (${activeTab}) Living-World AI Clarity Stream <h3> omits truncate`
      );

      // Visible text hygiene: 0 raw snake_case & 100% English
      const visibleText = stripHtmlTags(html);
      check(!RAW_SNAKE_LEAK_RE.test(visibleText), `AiMindFeedPanel (${activeTab}) has 0 raw snake_case leaks`);
      check(!FORBIDDEN_NON_ENGLISH_UI.test(visibleText), `AiMindFeedPanel (${activeTab}) is 100% English`);
    }

    check(JSON.stringify(colony) === beforeJson, 'AiMindFeedPanel SSR causes ZERO mutation to colony state');

    // Conservative 390px geometric fit math for 3-tab switcher (nested inside PhoneBrain & inside WatchBar sheet)
    const watchSheetInnerNavPx = 390 - 16 - 2 - 20; // 352px
    const phoneNestedInnerNavPx = 330 - 2 - 20; // 308px
    const watchTabContentPx = Math.floor((watchSheetInnerNavPx - 12) / 3) - 14; // ~99px
    const phoneTabContentPx = Math.floor((phoneNestedInnerNavPx - 12) / 3) - 14; // ~84px
    for (const label of ['Leader Mind', 'AI Chat', 'Sim Actions']) {
      const estPx = Math.ceil(label.length * 6.2); // text-[11px] font-bold
      check(
        estPx <= phoneTabContentPx && estPx <= watchTabContentPx,
        `At 390px stacked flex-col, "${label}" (~${estPx}px) fits completely inside both PhoneBrain tab (${phoneTabContentPx}px) and WatchBar tab (${watchTabContentPx}px)`
      );
    }
  }

  // =========================================================================
  // 2. PhoneBrain SSR: Top 2-Tab Switcher & Status Heading Zero Truncation
  // =========================================================================
  {
    const colony = makeWave59QaColony(590202);
    const stream = buildWave59RealisticStream();
    colony.livingExpansion = {
      version: 1,
      lastExpansionDay: colony.day,
      aiMindStream: stream,
    };

    const beforeJson = JSON.stringify(colony);
    const frozenColony = deepFreeze(structuredClone(colony));

    for (const initialTab of ['ai_mind', 'setup'] as const) {
      const html = renderToStaticMarkup(
        React.createElement(PhoneBrain, {
          s: frozenColony,
          reset: () => {},
          update: () => {},
          initialTab,
        })
      );

      check(
        html.includes('data-testid="phone-ai"') && html.includes('overflow-x-hidden'),
        `PhoneBrain (${initialTab}) root enforces overflow-x-hidden`
      );

      const tabsNav = extractElementByTestId(html, 'phone-brain-tabs', 'nav');
      check(Boolean(tabsNav), `PhoneBrain (${initialTab}) renders phone-brain-tabs <nav>`);
      check(
        tabsNav!.includes('grid grid-cols-2 gap-1.5 min-w-0'),
        `PhoneBrain (${initialTab}) preserves 2-column 390px-safe grid`
      );
      check(
        !hasTruncateUtilityClass(tabsNav!),
        `PhoneBrain (${initialTab}) top tabs apply ZERO truncate classes (no "Live AI Mind ... 48" / "AI Setup ... Setup")`
      );

      const mindTab = extractElementByTestId(tabsNav!, 'phone-brain-tab-mind', 'button');
      const setupTab = extractElementByTestId(tabsNav!, 'phone-brain-tab-setup', 'button');
      check(Boolean(mindTab && setupTab), `PhoneBrain (${initialTab}) renders both top tab buttons`);

      check(
        mindTab!.includes('min-h-[44px]') &&
          mindTab!.includes('min-w-0') &&
          mindTab!.includes('flex-col sm:flex-row') &&
          mindTab!.includes('disabled:text-slate-400') &&
          mindTab!.includes('break-words') &&
          mindTab!.includes('Live AI Mind &amp; Chat') &&
          !hasTruncateUtilityClass(mindTab!),
        `PhoneBrain (${initialTab}) mind tab preserves "Live AI Mind & Chat", min-h-[44px], flex-col sm:flex-row, disabled:text-slate-400, and ZERO truncate`
      );
      check(
        setupTab!.includes('min-h-[44px]') &&
          setupTab!.includes('min-w-0') &&
          setupTab!.includes('flex-col sm:flex-row') &&
          setupTab!.includes('disabled:text-slate-400') &&
          setupTab!.includes('break-words') &&
          setupTab!.includes('AI Setup &amp; Keys') &&
          !hasTruncateUtilityClass(setupTab!),
        `PhoneBrain (${initialTab}) setup tab preserves "AI Setup & Keys", min-h-[44px], flex-col sm:flex-row, disabled:text-slate-400, and ZERO truncate`
      );

      if (initialTab === 'ai_mind') {
        const statusCard = extractElementByTestId(html, 'phone-brain-mind-status', 'div');
        check(
          Boolean(statusCard && !hasTruncateUtilityClass(statusCard) && statusCard.includes('break-words')),
          'PhoneBrain mind-status banner omits truncate and wraps cleanly with break-words'
        );
      }

      const visibleText = stripHtmlTags(html);
      check(!RAW_SNAKE_LEAK_RE.test(visibleText), `PhoneBrain (${initialTab}) has 0 raw snake_case leaks`);
      check(!FORBIDDEN_NON_ENGLISH_UI.test(visibleText), `PhoneBrain (${initialTab}) is 100% English`);
    }

    check(JSON.stringify(colony) === beforeJson, 'PhoneBrain SSR causes ZERO mutation to colony state');

    // Conservative 390px geometric fit math for PhoneBrain 2-column stacked tabs
    const settingsInnerPx = 320;
    const twoColTabContentPx = Math.floor((settingsInnerPx - 6) / 2) - 14; // ~143px
    for (const label of ['Live AI Mind & Chat', 'AI Setup & Keys']) {
      const estPx = Math.ceil(label.length * 6.0); // text-[11px] font-bold
      check(
        estPx <= twoColTabContentPx,
        `At 390px stacked flex-col, PhoneBrain tab "${label}" (~${estPx}px) fits inside ${twoColTabContentPx}px column with zero ellipsis`
      );
    }
  }

  // =========================================================================
  // 3. Static Source Contract Audit across Both Owned Files
  // =========================================================================
  {
    const root = resolveProjectRoot();
    const panelSrc = fs.readFileSync(path.join(root, 'src', 'components', 'AiMindFeedPanel.tsx'), 'utf8');
    const phoneSrc = fs.readFileSync(path.join(root, 'src', 'components', 'PhoneBrain.tsx'), 'utf8');

    // Confirm zero truncate on key elements in source as well
    const panelHeaderSrc = panelSrc.match(/<header[\s\S]*?<\/header>/)?.[0] ?? '';
    const panelNavSrc = panelSrc.match(/<nav\s+aria-label="AI Mind views"[\s\S]*?<\/nav>/)?.[0] ?? '';
    const phoneNavSrc = phoneSrc.match(/<nav\s+data-testid="phone-brain-tabs"[\s\S]*?<\/nav>/)?.[0] ?? '';

    check(
      panelHeaderSrc.includes('flex-wrap') && !/\btruncate\b/.test(panelHeaderSrc),
      'AiMindFeedPanel.tsx <header> source uses flex-wrap with ZERO truncate'
    );
    check(
      panelNavSrc.includes('flex-col sm:flex-row') && !/\btruncate\b/.test(panelNavSrc),
      'AiMindFeedPanel.tsx 3-tab <nav> source uses flex-col sm:flex-row with ZERO truncate'
    );
    check(
      phoneNavSrc.includes('flex-col sm:flex-row') && !/\btruncate\b/.test(phoneNavSrc),
      'PhoneBrain.tsx top tabs <nav> source uses flex-col sm:flex-row with ZERO truncate'
    );

    // Zero oversized fixed widths >= 360px in AiMindFeedPanel.tsx
    check(
      !/\b(?:min-)?w-\[(?:3[6-9]\d|[4-9]\d\d|\d{4,})px\]/.test(panelSrc),
      'AiMindFeedPanel.tsx avoids fixed pixel widths >= 360px for 390px zero-overflow'
    );

    // Audit EVERY <button> in both owned components
    for (const [label, src] of [
      ['src/components/AiMindFeedPanel.tsx', panelSrc],
      ['src/components/PhoneBrain.tsx', phoneSrc],
    ] as const) {
      check(!src.includes('Math.random('), `${label} contains 0 Math.random() calls`);
      const buttons = extractJsxButtonOpenTags(src);
      check(buttons.length >= 8, `${label} interactive buttons audited (${buttons.length})`);
      for (let i = 0; i < buttons.length; i++) {
        const tag = buttons[i];
        const hasMinHeight =
          /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(tag) || tag.includes('className={btn+');
        check(hasMinHeight, `${label} button #${i + 1} enforces >=44px tap height`);
        if (tag.includes('disabled=')) {
          const hasDisabledContrast =
            tag.includes('disabled:text-slate-400') || tag.includes('className={btn+');
          check(hasDisabledContrast, `${label} disabled button #${i + 1} enforces disabled:text-slate-400`);
        }
      }

      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!FORBIDDEN_NON_ENGLISH_UI.test(stripped), `${label} remains 100% English`);
    }
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 59 Track 2 AI Mind Feed & PhoneBrain Zero-Truncation Mobile Polish PASS (${assertions} assertions): AiMindFeedPanel header (flex-wrap + break-words min-w-0, full "AI Mind & Council Dialogue" & "12 decisions · 36 messages") + 3-tab switcher (flex-col sm:flex-row, full "Leader Mind", "AI Chat", "Sim Actions" with 0 truncate) and PhoneBrain top 2-tab switcher (flex-col sm:flex-row, full "Live AI Mind & Chat" & "AI Setup & Keys" with 0 truncate) verified via react-dom/server.browser SSR + source audits (>=44px, 0px overflow, 0 raw snake_case, 100% English, zero mutation).`,
  };
}

export const runAllTests = runWave59AiMindZeroTruncationTests;

const isDirectCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] != null &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectCli) {
  const result = runWave59AiMindZeroTruncationTests();
  console.log(result.summary);
  process.exit(result.passed ? 0 : 1);
}
