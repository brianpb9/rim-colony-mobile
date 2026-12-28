import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIVE_DRAMA_FILTERS } from '../src/components/LiveDramaRibbon';
import { watchFollowLabel } from '../src/components/WatchBar';

function resolveProjectRoot(): string {
  const candidates = [process.cwd()];
  try {
    candidates.push(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
  } catch {
    // ignore
  }
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'package.json')) && fs.existsSync(path.join(dir, 'src', 'App.tsx'))) {
      return dir;
    }
  }
  return process.cwd();
}

function extractJsxButtonOpenTags(src: string): string[] {
  const tags: string[] = [];
  let idx = 0;
  while (idx < src.length) {
    const start = src.indexOf('<button', idx);
    if (start === -1) break;
    const nextChar = src[start + 7];
    if (nextChar && !/[\s/>]/.test(nextChar)) {
      idx = start + 7;
      continue;
    }
    let pos = start + 7;
    let braceDepth = 0;
    let quote: '"' | "'" | '`' | null = null;
    while (pos < src.length) {
      const ch = src[pos];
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
        tags.push(src.slice(start, pos + 1));
        pos++;
        break;
      }
      pos++;
    }
    idx = pos;
  }
  return tags;
}

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

export function runWave11MobilePolishTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: boolean, msg: string) => {
    assertions++;
    if (!cond) throw new Error(`wave11MobilePolish failed: ${msg}`);
  };

  const root = resolveProjectRoot();
  const societySrc = fs.readFileSync(path.join(root, 'src', 'components', 'SocietyModal.tsx'), 'utf8');
  const watchSrc = fs.readFileSync(path.join(root, 'src', 'components', 'WatchBar.tsx'), 'utf8');
  const ribbonSrc = fs.readFileSync(path.join(root, 'src', 'components', 'LiveDramaRibbon.tsx'), 'utf8');
  const profileSrc = fs.readFileSync(path.join(root, 'src', 'components', 'CharacterProfileModal.tsx'), 'utf8');
  const eraSrc = fs.readFileSync(path.join(root, 'src', 'components', 'EraForgeRoadmapModal.tsx'), 'utf8');

  // ---------------------------------------------------------------------------
  // 1. SocietyModal.tsx — 390px Portrait Header (Zero Eyebrow Wrap / Colony Name Breathing Room)
  // ---------------------------------------------------------------------------
  {
    const headerMatch = societySrc.match(/<header[\s\S]*?<\/header>/);
    check(Boolean(headerMatch), 'SocietyModal renders a <header> landmark');
    const header = headerMatch![0];

    check(
      header.includes('flex-col sm:flex-row'),
      'SocietyModal header uses responsive 2-row mobile / 1-row desktop layout'
    );
    check(
      /whitespace-nowrap[^>]*>Society · Day \{s\.day\}/.test(header),
      'SocietyModal eyebrow "Society · Day X" enforces whitespace-nowrap so day number never wraps'
    );
    check(
      header.includes('shrink-0 whitespace-nowrap') && header.includes('sm:order-2'),
      'SocietyModal header separates action buttons from title row on 390px so colonyName never clips to "First Ro..."'
    );

    const headerButtons = extractJsxButtonOpenTags(header);
    check(headerButtons.length === 3, `SocietyModal header has 3 action buttons (Back, Inn, Briefing); got ${headerButtons.length}`);
    for (let i = 0; i < headerButtons.length; i++) {
      check(
        /min-h-11|min-h-\[4[4-9]px\]/.test(headerButtons[i]),
        `SocietyModal header button #${i + 1} enforces >=44px tap target`
      );
      check(
        headerButtons[i].includes('whitespace-nowrap'),
        `SocietyModal header button #${i + 1} enforces whitespace-nowrap`
      );
    }
  }

  // ---------------------------------------------------------------------------
  // 2. WatchBar.tsx — Camera Control Zero-Truncation at 390px
  // ---------------------------------------------------------------------------
  {
    check(watchFollowLabel('director') === 'Auto', 'watchFollowLabel maps director mode to compact "Auto"');
    check(watchFollowLabel(null) === 'Free', 'watchFollowLabel maps null follow to compact "Free"');
    check(
      watchFollowLabel('project', undefined, true) === 'Plan',
      'watchFollowLabel maps project view to compact "Plan"'
    );
    check(
      watchFollowLabel('pawn-1', 'Bram', false) === 'Bram',
      'watchFollowLabel preserves followed colonist name'
    );
    check(
      watchFollowLabel('director').length <= 5 && watchFollowLabel(null).length <= 5,
      'Default WatchBar camera labels stay <= 5 chars to prevent "Cam..." truncation on 390px'
    );

    const followBlockMatch = watchSrc.match(/<label[\s\S]*?<\/label>/);
    check(Boolean(followBlockMatch), 'WatchBar renders camera follow <label>');
    const followBlock = followBlockMatch![0];
    check(
      followBlock.includes('rw-follow') &&
        followBlock.includes('shrink-0') &&
        followBlock.includes('whitespace-nowrap'),
      'WatchBar camera follow label enforces shrink-0 and whitespace-nowrap'
    );
    check(
      followBlock.includes("flex: '0 0 auto'"),
      'WatchBar camera follow label prevents unlayered CSS flex shrinking at 390px'
    );
    check(
      followBlock.includes('aria-label="Follow"') &&
        followBlock.includes('Automatic camera') &&
        followBlock.includes('Fixed camera'),
      'WatchBar preserves full accessible camera <select> options'
    );
    check(
      watchSrc.includes('data-testid="watch-live-drama-btn"') &&
        watchSrc.includes('min-h-[44px] shrink-0 whitespace-nowrap'),
      'WatchBar Mind button enforces >=44px tap target and nowrap'
    );
  }

  // ---------------------------------------------------------------------------
  // 3. LiveDramaRibbon.tsx — 4 Compact Filter Pills 100% Readable on 390px
  // ---------------------------------------------------------------------------
  {
    check(LIVE_DRAMA_FILTERS.length === 4, 'LIVE_DRAMA_FILTERS exposes exactly 4 tabs');
    check(
      LIVE_DRAMA_FILTERS.map((t) => t.shortLabel).join('|') === 'All|AI Mind|Drama|World',
      'LIVE_DRAMA_FILTERS exposes crisp compact shortLabels: All | AI Mind | Drama | World'
    );
    check(
      LIVE_DRAMA_FILTERS.map((t) => t.label).join('|') === 'All|AI Mind|Drama & Bonds|World & Civ',
      'LIVE_DRAMA_FILTERS preserves full semantic labels for accessibility and compatibility'
    );
    check(
      LIVE_DRAMA_FILTERS.every((t) => t.shortLabel.length <= 7),
      'Every filter pill shortLabel is <= 7 chars so all 4 pills fit comfortably on 390px'
    );

    const filterSectionMatch = ribbonSrc.match(/data-testid="live-drama-filters"[\s\S]*?<\/div>/);
    check(Boolean(filterSectionMatch), 'LiveDramaRibbon renders live-drama-filters strip');
    const filterSection = filterSectionMatch![0];
    check(
      filterSection.includes('{tab.shortLabel}'),
      'LiveDramaRibbon filter pills render compact tab.shortLabel'
    );
    check(
      filterSection.includes('shrink-0 whitespace-nowrap min-h-[44px]'),
      'LiveDramaRibbon filter pills enforce shrink-0, whitespace-nowrap, and >=44px height'
    );
    check(
      filterSection.includes('aria-label={`${tab.label} (${count})`}'),
      'LiveDramaRibbon filter pills announce full accessible label and count'
    );
  }

  // ---------------------------------------------------------------------------
  // 4. CharacterProfileModal.tsx & EraForgeRoadmapModal.tsx — Zero Orphan Badge Wraps
  // ---------------------------------------------------------------------------
  {
    // CharacterProfileModal: Memory Ring (8+8)
    check(
      profileSrc.includes('Memory Ring (8+8)') &&
        !profileSrc.includes('Categorized Memory Ring (8 + 8)'),
      'CharacterProfileModal shortens Memory Ring header to crisp "Memory Ring (8+8)"'
    );
    const memRingMatch = profileSrc.match(/data-testid="profile-memory-ring"[\s\S]{0,700}/);
    check(Boolean(memRingMatch), 'CharacterProfileModal renders profile-memory-ring section');
    check(
      memRingMatch![0].includes('whitespace-nowrap') &&
        memRingMatch![0].includes('whitespace-nowrap shrink-0'),
      'Memory Ring heading and Core/Short-Term count badge enforce whitespace-nowrap'
    );

    // CharacterProfileModal: Opinion badges (both bond cards and social list)
    const opinionMatches = profileSrc.match(/<span[^>]*>\s*Opinion \{/g) ?? [];
    check(
      opinionMatches.length === 2,
      `CharacterProfileModal renders 2 Opinion badge sites (got ${opinionMatches.length})`
    );
    for (let i = 0; i < opinionMatches.length; i++) {
      check(
        opinionMatches[i].includes('whitespace-nowrap shrink-0'),
        `CharacterProfileModal Opinion badge #${i + 1} enforces whitespace-nowrap shrink-0`
      );
    }
    check(
      profileSrc.includes('w-16 sm:w-24 h-1.5'),
      'CharacterProfileModal social opinion bar uses compact mobile width (w-16 sm:w-24) so Opinion never wraps'
    );

    // EraForgeRoadmapModal: "0 preserved" & sibling count/status badges
    check(
      /whitespace-nowrap shrink-0">\s*\{vm\.manuals\.length\} preserved/.test(eraSrc),
      'EraForgeRoadmapModal "{vm.manuals.length} preserved" badge enforces whitespace-nowrap shrink-0'
    );
    check(
      /whitespace-nowrap shrink-0">\s*\{vm\.totalProstheticStock\} in clinic stock/.test(eraSrc),
      'EraForgeRoadmapModal clinic stock badge enforces whitespace-nowrap shrink-0'
    );
    check(
      /whitespace-nowrap shrink-0">\s*Stock: \{row\.stockCount\}/.test(eraSrc),
      'EraForgeRoadmapModal per-prosthetic Stock badge enforces whitespace-nowrap shrink-0'
    );
    check(
      eraSrc.includes('whitespace-nowrap shrink-0">{m.eraHint}') &&
        eraSrc.includes('whitespace-nowrap shrink-0">\n                    {vm.storageBonus.shelfLifeLabel}'),
      'EraForgeRoadmapModal milestone eraHint and Cold Cellar shelfLife badges enforce whitespace-nowrap shrink-0'
    );
  }

  // ---------------------------------------------------------------------------
  // 5. Cross-File English-Only, >=44px Touch Target & Entry Bundle Size Audits
  // ---------------------------------------------------------------------------
  {
    const files: ReadonlyArray<[string, string]> = [
      ['src/components/SocietyModal.tsx', societySrc],
      ['src/components/WatchBar.tsx', watchSrc],
      ['src/components/LiveDramaRibbon.tsx', ribbonSrc],
      ['src/components/CharacterProfileModal.tsx', profileSrc],
      ['src/components/EraForgeRoadmapModal.tsx', eraSrc],
    ];
    for (const [rel, src] of files) {
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!FORBIDDEN_NON_ENGLISH_UI.test(stripped), `${rel} remains 100% English-only`);
    }

    // Verify all <button> tags in SocietyModal, LiveDramaRibbon, EraForgeRoadmapModal enforce >=44px
    for (const [rel, src] of [
      ['src/components/SocietyModal.tsx', societySrc],
      ['src/components/LiveDramaRibbon.tsx', ribbonSrc],
      ['src/components/EraForgeRoadmapModal.tsx', eraSrc],
    ] as const) {
      const buttons = extractJsxButtonOpenTags(src);
      check(buttons.length >= 4, `${rel} renders interactive buttons (${buttons.length})`);
      for (let i = 0; i < buttons.length; i++) {
        check(
          /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(buttons[i]),
          `${rel} button #${i + 1} enforces >=44px tap target`
        );
      }
    }

    // Optional dist bundle guard when built
    const assetsDir = path.join(root, 'dist', 'assets');
    if (fs.existsSync(assetsDir)) {
      const jsFiles = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.js'));
      const entryChunk = jsFiles.find((f) => /^index-.*\.js$/.test(f));
      if (entryChunk) {
        const kb = fs.statSync(path.join(assetsDir, entryChunk)).size / 1024;
        check(kb <= 282, `Entry JS bundle stays <= 282 kB (actual: ${kb.toFixed(2)} kB)`);
      }
    }
  }

  return {
    assertions,
    detail:
      'Wave 11 390px mobile visual polish verified: SocietyModal responsive 2-row header + nowrap Day eyebrow, WatchBar compact Auto/Free/Plan camera control with zero ellipsis truncation, LiveDramaRibbon 4 compact filter pills (All|AI Mind|Drama|World), CharacterProfileModal Memory Ring (8+8) + Opinion nowrap, EraForgeRoadmapModal preserved/stock nowrap badges, English-only & >=44px touch targets',
  };
}

export const runAllTests = runWave11MobilePolishTests;
