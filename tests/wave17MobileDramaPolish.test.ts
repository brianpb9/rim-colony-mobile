import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildLiveDramaEntries,
  LIVE_DRAMA_FILTERS,
  sanitizeDramaDisplayText,
  sanitizeLiveDramaText,
} from '../src/components/LiveDramaRibbon';
import { clearAdvice, clearCouncilFeed, recordCouncilFeed } from '../src/game/ai/adviser';
import { emitLiving, endHandsFree, startHandsFree } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import type { GameState } from '../src/game/types';
import { announce } from '../src/game/world/campNews';

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

function resolveProjectRoot(): string {
  const candidates = [process.cwd()];
  try {
    candidates.push(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
  } catch {
    // ignore
  }
  for (const dir of candidates) {
    if (
      fs.existsSync(path.join(dir, 'package.json')) &&
      fs.existsSync(path.join(dir, 'src', 'components', 'LiveDramaRibbon.tsx'))
    ) {
      return dir;
    }
  }
  return process.cwd();
}

function makeTestColony(seed = 170101): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Dawnridge Watch',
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
  );
  state.day = 4;
  state.hour = 14;
  state.gameTime = 480;
  state.crashPods = [];
  state.alerts = [];
  state.eventHistory = [];
  state.campNews = undefined;
  state.pendingEvent = null;
  state.pendingRaidNegotiation = null;
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.nextEventAt = 1e6;
  state.pawns = state.pawns.filter((p) => p.faction === 'colony');
  clearAdvice(state);
  clearCouncilFeed(state);
  markGridDirty(state);
  return state;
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

export function runWave17MobileDramaPolishTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`wave17MobileDramaPolish failed: ${msg}`);
  };

  const root = resolveProjectRoot();
  const ribbonSrc = fs.readFileSync(path.join(root, 'src', 'components', 'LiveDramaRibbon.tsx'), 'utf8');
  const profileSrc = fs.readFileSync(path.join(root, 'src', 'components', 'CharacterProfileModal.tsx'), 'utf8');
  const inspectorSrc = fs.readFileSync(path.join(root, 'src', 'components', 'ColonistInspector.tsx'), 'utf8');
  const worldModalSrc = fs.readFileSync(path.join(root, 'src', 'components', 'WorldModal.tsx'), 'utf8');

  // =========================================================================
  // 1. LiveDramaRibbon: sanitizeDramaDisplayText (strip raw IDs & capitalize)
  // =========================================================================
  {
    check(
      sanitizeDramaDisplayText('chatting with raya') === 'Chatting with Raya',
      `Capitalizes activity phrase & colonist name (got "${sanitizeDramaDisplayText('chatting with raya')}")`
    );
    check(
      sanitizeDramaDisplayText('talking to elena about hearth repairs') === 'Talking to Elena about hearth repairs',
      `Capitalizes proper name after "to " (got "${sanitizeDramaDisplayText('talking to elena about hearth repairs')}")`
    );
    check(
      sanitizeDramaDisplayText('message from kael') === 'Message from Kael',
      `Capitalizes proper name after "from " (got "${sanitizeDramaDisplayText('message from kael')}")`
    );
    check(
      sanitizeDramaDisplayText('chatting with astra') === 'Chatting with Astra',
      `Capitalizes custom proper noun after "with " (got "${sanitizeDramaDisplayText('chatting with astra')}")`
    );
    check(
      sanitizeDramaDisplayText('Torin shifted to cooking.') === 'Torin shifted to cooking.',
      'Preserves lowercase common activity nouns after "to " (cooking)'
    );
    check(
      sanitizeDramaDisplayText('Survived Ash Marauder with a lasting frontier mark.') ===
        'Survived Ash Marauder with a lasting frontier mark.',
      'Preserves common articles/adjectives after "with "'
    );

    const dirtyWithIds =
      ' · practice-2-col_my6utxic_29-2 · · life-96 · col_my6utxic_29 · pawn_scout_42 · chatting with raya · ';
    const cleanedDirty = sanitizeDramaDisplayText(dirtyWithIds);
    check(
      cleanedDirty === 'Chatting with Raya',
      `Strips practice/life/col/pawn IDs and collapses stray separators (got "${cleanedDirty}")`
    );

    const onlyIds = ' · practice-2-col_my6utxic_29-2 · life-96 · col_abc123 · pawn_99 · ';
    check(
      sanitizeDramaDisplayText(onlyIds) === '',
      `Pure raw-ID strings collapse cleanly to empty string (got "${sanitizeDramaDisplayText(onlyIds)}")`
    );

    const mixedActorClause = 'Bram · practice-4-col_abc_7 · chatting with raya (life-96)';
    check(
      sanitizeDramaDisplayText(mixedActorClause) === 'Bram · Chatting with Raya',
      `Strips inline & parenthesized internal IDs while keeping actor and capitalized phrase (got "${sanitizeDramaDisplayText(mixedActorClause)}")`
    );

    // Still redacts API keys & PII cleanly
    const secretSample = 'chatting with raya sk-proj-wave17SecretKey987654321 commander@example.com';
    const cleanSecret = sanitizeLiveDramaText(secretSample, 140);
    check(
      !cleanSecret.includes('sk-proj-wave17SecretKey987654321') &&
        !cleanSecret.includes('commander@example.com') &&
        cleanSecret.includes('Chatting with Raya'),
      'sanitizeDramaDisplayText + sanitizeLiveDramaText keep secret/PII redaction intact alongside capitalization'
    );

    // End-to-end buildLiveDramaEntries integration with raw IDs & lowercase phrases
    const state = makeTestColony(170101);
    const [bram, raya] = state.pawns;
    bram.name = 'Bram';
    raya.name = 'Raya';

    check(startHandsFree(state) === true, 'Hands-free activated for LiveDramaRibbon sanitization integration');
    emitLiving(state, {
      kind: 'fact',
      actor: bram.id,
      plan: 'practice-2-col_my6utxic_29-2',
      text: 'chatting with raya · practice-2-col_my6utxic_29-2',
      why: 'life-96 · bond deepened with raya (col_my6utxic_29)',
      memory: 'bond',
    });
    recordCouncilFeed(state, {
      role: 'crew',
      provider: 'local',
      model: 'Local AI',
      proposal: 'chatting with raya -> Bram',
      status: 'applied',
      reason: 'pawn_abc_12 · life-96 · morale lift with raya',
      estTokens: 42,
      at: state.gameTime,
    });
    announce(state, {
      actor: bram,
      other: raya,
      category: 'ring',
      title: 'practice-2-col_my6utxic_29-2 · hearth bond with raya',
      text: 'life-96 · chatting with raya by the hearth',
      plan: 'ring-9',
    });

    const entries = buildLiveDramaEntries(state);
    check(entries.length >= 3, `buildLiveDramaEntries returns sanitized entries (got ${entries.length})`);
    const rawIdLeakRegex = /\b(?:practice-\d+-[a-z0-9_-]+|life-\d+|col_[a-z0-9_]+|pawn_[a-z0-9_]+)\b/i;
    for (const entry of entries) {
      check(
        !rawIdLeakRegex.test(entry.headline) && !rawIdLeakRegex.test(entry.detail),
        `LiveDramaEntry (${entry.source}) leaks zero raw internal IDs: "${entry.headline}" / "${entry.detail}"`
      );
      check(
        !/·\s*·|^\s*·|·\s*$/.test(entry.headline) && !/·\s*·|^\s*·|·\s*$/.test(entry.detail),
        `LiveDramaEntry (${entry.source}) has zero stray middle-dot separators`
      );
    }
    check(
      entries.some((e) => e.headline.includes('Chatting with Raya') || e.detail.includes('Chatting with Raya')),
      'LiveDramaEntries surface properly capitalized "Chatting with Raya"'
    );
    endHandsFree(state);

    // Static verification that JSX applies sanitizeDramaDisplayText to rendered pill & card fields
    check(
      ribbonSrc.includes('const pillHeadline = sanitizeDramaDisplayText(') &&
        ribbonSrc.includes('const displayBadge = sanitizeDramaDisplayText(entry.badge)') &&
        ribbonSrc.includes('const displayHeadline = sanitizeDramaDisplayText(entry.headline)') &&
        ribbonSrc.includes('const displayDetail = sanitizeDramaDisplayText(entry.detail)'),
      'LiveDramaRibbon applies sanitizeDramaDisplayText to every rendered pill headline, badge, title, and detail'
    );
  }

  // =========================================================================
  // 2. LiveDramaRibbon: All 4 Filter Chips Fit Cleanly Inside 344px Drawer (844x390)
  // =========================================================================
  {
    check(
      LIVE_DRAMA_FILTERS.length === 4 &&
        LIVE_DRAMA_FILTERS.map((f) => f.shortLabel).join('|') === 'All|AI Mind|Drama|World',
      'LIVE_DRAMA_FILTERS keeps all 4 compact chips (All | AI Mind | Drama | World)'
    );

    const filterSectionMatch = ribbonSrc.match(/data-testid="live-drama-filters"[\s\S]*?<\/div>/);
    check(Boolean(filterSectionMatch), 'LiveDramaRibbon renders data-testid="live-drama-filters"');
    const filterSection = filterSectionMatch![0];

    check(
      filterSection.includes('px-2 ') && filterSection.includes('gap-1 '),
      'live-drama-filters container uses tight px-2 padding and gap-1 spacing'
    );
    check(
      filterSection.includes('shrink-0 whitespace-nowrap min-h-[44px] px-2 rounded-full border text-[11px] font-bold'),
      'Filter chips enforce px-2, text-[11px], shrink-0, whitespace-nowrap, and >= 44px touch height'
    );
    check(
      filterSection.includes('px-1 py-0.5 rounded-full bg-black/25 text-[10px]'),
      'Filter count badges use compact px-1 + text-[10px] to keep total row width <= 320px'
    );

    // Conservative pixel width audit for 344px landscape drawer (326px inner width)
    const charWidthPx = 6.5; // 11px bold sans-serif upper bound
    const chipChromePx = 16 + 2 + 4 + 20; // px-2 (16) + border (2) + gap-1 (4) + 2-digit count badge (20)
    const totalRowPx =
      LIVE_DRAMA_FILTERS.reduce((sum, tab) => sum + Math.ceil(tab.shortLabel.length * charWidthPx) + chipChromePx, 0) +
      (LIVE_DRAMA_FILTERS.length - 1) * 4; // gap-1 = 4px
    check(
      totalRowPx <= 320,
      `Estimated 4-chip filter row width (${totalRowPx}px) fits cleanly inside <= 320px inner budget of 344px drawer`
    );
  }

  // =========================================================================
  // 3. LiveDramaRibbon: Collapsed Pill Clearance vs. Top Alert Row at 844x390
  // =========================================================================
  {
    const ribbonDivMatch = ribbonSrc.match(/data-testid="live-drama-ribbon"[\s\S]*?>/);
    check(Boolean(ribbonDivMatch), 'LiveDramaRibbon renders data-testid="live-drama-ribbon"');
    const ribbonTag = ribbonDivMatch![0];

    check(
      ribbonTag.includes('rf-live-drama-ribbon') &&
        ribbonTag.includes('w-[min(344px,calc(100vw-240px))]') &&
        !ribbonTag.includes('max-w-full'),
      'live-drama-ribbon preserves Wave 15 safe-lane classes without max-w-full override'
    );
    check(
      ribbonTag.includes('data-landscape-clearance={isLandscape ? \'right-lane\' : undefined}') &&
        ribbonTag.includes('style={landscapeRibbonStyle}'),
      'live-drama-ribbon applies explicit landscape right-lane clearance style'
    );
    check(
      ribbonSrc.includes("alignSelf: 'flex-end'") &&
        ribbonSrc.includes("marginLeft: 'auto'") &&
        ribbonSrc.includes("marginRight: 'calc(max(2px, var(--rf-feedback, 0px)) + 54px)'") &&
        ribbonSrc.includes("maxWidth: 'min(328px, calc(100vw - 320px))'"),
      'Short-landscape collapsed ribbon aligns to right safe lane clear of left alert pills (Starvation Risk) and right map rail'
    );
  }

  // =========================================================================
  // 4. CharacterProfileModal: No Orphan Middle Dot in Header Subtitle (390px)
  // =========================================================================
  {
    const subtitleMatch = profileSrc.match(/data-testid="profile-header-subtitle"[\s\S]*?<\/div>/);
    check(Boolean(subtitleMatch), 'CharacterProfileModal renders data-testid="profile-header-subtitle"');
    const subtitleBlock = subtitleMatch![0];

    check(
      !subtitleBlock.includes('&middot;') && !subtitleBlock.includes('·'),
      'Character Profile header subtitle contains ZERO middle-dot separators that could dangle on wrap at 390px'
    );
    check(
      subtitleBlock.includes('flex-wrap') &&
        subtitleBlock.includes('Age {pawn.age ?? 28}') &&
        subtitleBlock.includes("pawn.backstory || 'Frontier Settler'") &&
        subtitleBlock.includes("'Joined Day ' + lifeStats.joinedDay"),
      'Character Profile header subtitle preserves Age, backstory, and Joined Day inside flex-wrap container'
    );
    const chipSpans = subtitleBlock.match(/<span\b[^>]*>/g) ?? [];
    check(chipSpans.length === 3, `Header subtitle renders 3 clean metadata chips (got ${chipSpans.length})`);
    for (let i = 0; i < chipSpans.length; i++) {
      check(
        chipSpans[i].includes('whitespace-nowrap'),
        `Header subtitle chip #${i + 1} enforces whitespace-nowrap`
      );
    }

    // Origin Profession/Mentor/Limitation also free of dangling middle dots
    check(
      profileSrc.includes('Profession: {professionOf(pawn).name}') &&
        !profileSrc.includes('Profession · {professionOf(pawn).name}'),
      'Character Profile origin Profession/Mentor metadata renders as clean chips without dangling middots'
    );
  }

  // =========================================================================
  // 5. ColonistInspector: Sticky Footer Action Row (Full Profile / Hold Here / Locate)
  // =========================================================================
  {
    const rootDivMatch = inspectorSrc.match(/className=\{`rp-inspector[\s\S]*?>/);
    check(Boolean(rootDivMatch), 'ColonistInspector renders rp-inspector root shell');
    check(
      rootDivMatch![0].includes('flex flex-col overflow-hidden'),
      'ColonistInspector root uses flex-col overflow-hidden shell so body scrolls independently from footer'
    );

    const scrollBodyIdx = inspectorSrc.indexOf('data-testid="inspector-scroll-body"');
    const stickyFooterIdx = inspectorSrc.indexOf('data-testid="inspector-sticky-actions"');
    check(
      scrollBodyIdx > 0 && stickyFooterIdx > scrollBodyIdx,
      'ColonistInspector separates inspector-scroll-body from pinned inspector-sticky-actions footer'
    );

    const scrollBodyTag = inspectorSrc.slice(scrollBodyIdx, inspectorSrc.indexOf('>', scrollBodyIdx) + 1);
    check(
      scrollBodyTag.includes('flex-1 min-h-0 overflow-y-auto'),
      'inspector-scroll-body uses flex-1 min-h-0 overflow-y-auto'
    );

    const stickyFooterBlock = inspectorSrc.slice(stickyFooterIdx);
    const stickyFooterOpenTag = stickyFooterBlock.slice(0, stickyFooterBlock.indexOf('>') + 1);
    check(
      stickyFooterOpenTag.includes('sticky bottom-0') && stickyFooterOpenTag.includes('shrink-0'),
      'inspector-sticky-actions footer enforces sticky bottom-0 and shrink-0'
    );
    check(
      stickyFooterBlock.includes('Full Profile') &&
        stickyFooterBlock.includes('Hold Here') &&
        stickyFooterBlock.includes('Locate'),
      'inspector-sticky-actions footer contains Full Profile, Hold Here, and Locate actions'
    );
  }

  // =========================================================================
  // 6. WorldModal: High-Contrast Accessible Disabled Echo Dynasty Buttons
  // =========================================================================
  {
    const panelStart = worldModalSrc.indexOf('data-testid="echo-dynasty-panel"');
    check(panelStart > 0, 'WorldModal renders data-testid="echo-dynasty-panel"');
    const panelEnd = worldModalSrc.indexOf('Colony Growth Time-Lapse Replay', panelStart);
    check(panelEnd > panelStart, 'Located echo-dynasty-panel boundary');
    const panelBlock = worldModalSrc.slice(panelStart, panelEnd);

    const slateMatches =
      panelBlock.match(/bg-slate-800\/80 text-slate-300 border-slate-600\/70/g) ?? [];
    check(
      slateMatches.length === 3,
      `All 3 Echo Dynasty treaty/aid buttons (Trade Pact, Federation, Request Aid) use high-contrast muted slate when disabled (found ${slateMatches.length})`
    );
    check(
      !panelBlock.includes('rim-btn-brass disabled:opacity-45') &&
        !panelBlock.includes('rim-btn-steel disabled:opacity-45'),
      'Removed low-contrast muted-tan disabled:opacity-45 overrides from Echo Dynasty treaty/aid buttons'
    );
    check(
      worldModalSrc.includes('data-testid="frontier-mystery-panel"'),
      'Zero regression to Wave 14 frontier-mystery-panel in WorldModal.tsx'
    );
  }

  // =========================================================================
  // 7. Cross-File Audits: >= 44px Tap Targets, 100% English & <= 285 kB Entry JS
  // =========================================================================
  {
    const panelStart = worldModalSrc.indexOf('data-testid="echo-dynasty-panel"');
    const panelEnd = worldModalSrc.indexOf('Colony Growth Time-Lapse Replay', panelStart);
    const echoPanelBlock = worldModalSrc.slice(panelStart, panelEnd);

    for (const [label, src] of [
      ['src/components/LiveDramaRibbon.tsx', ribbonSrc],
      ['src/components/CharacterProfileModal.tsx', profileSrc],
      ['src/components/ColonistInspector.tsx', inspectorSrc],
      ['src/components/WorldModal.tsx (echo-dynasty-panel)', echoPanelBlock],
    ] as const) {
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!FORBIDDEN_NON_ENGLISH_UI.test(stripped), `${label} remains 100% English`);

      const buttons = extractJsxButtonOpenTags(src);
      check(buttons.length >= 4, `${label} interactive buttons scanned (${buttons.length})`);
      for (let i = 0; i < buttons.length; i++) {
        check(
          /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(buttons[i]),
          `${label} button #${i + 1} meets >= 44px touch target`
        );
      }
    }

    const assetsDir = path.join(root, 'dist', 'assets');
    if (fs.existsSync(assetsDir)) {
      const entryChunk = fs.readdirSync(assetsDir).find((f) => /^index-[^.]+\.js$/.test(f));
      check(Boolean(entryChunk), 'dist/assets emits index-*.js entry bundle');
      if (entryChunk) {
        const kb = fs.statSync(path.join(assetsDir, entryChunk)).size / 1024;
        check(kb <= 285, `Entry JS bundle ${entryChunk} (${kb.toFixed(2)} kB) stays <= 285 kB`);
      }
    }
  }

  return {
    assertions,
    detail:
      'Wave 17 Track 1 Live Mobile QA Polish verified: sanitizeDramaDisplayText strips raw IDs & capitalizes phrases/names, 4 LiveDramaRibbon filter chips fit inside 344px drawer, collapsed ribbon clears 844x390 top alerts, CharacterProfileModal subtitle uses clean nowrap chips without orphan middots, ColonistInspector pins sticky footer actions, and WorldModal disabled Echo Dynasty buttons use accessible slate contrast (>=44px, 100% English, <=285 kB)',
  };
}

export const runAllTests = runWave17MobileDramaPolishTests;
