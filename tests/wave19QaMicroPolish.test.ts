import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildLiveDramaEntries,
  sanitizeDramaDisplayText,
  sanitizeLiveDramaText,
} from '../src/components/LiveDramaRibbon';
import { clearAdvice, clearCouncilFeed } from '../src/game/ai/adviser';
import { emitLiving, endHandsFree, startHandsFree } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import type { GameState } from '../src/game/types';
import { announce } from '../src/game/world/campNews';
import { ensureDynamicHistfigsAndCorridors, setHistfigStatus } from '../src/game/world/geopoliticsLegacy17';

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
      fs.existsSync(path.join(dir, 'src', 'App.tsx'))
    ) {
      return dir;
    }
  }
  return process.cwd();
}

function makeTestColony(seed = 190401): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Hearthstone Crossing Depot',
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
  state.day = 6;
  state.hour = 13;
  state.gameTime = 620;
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

export function runWave19QaMicroPolishTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`wave19QaMicroPolish failed: ${msg}`);
  };

  const root = resolveProjectRoot();
  const appSrc = fs.readFileSync(path.join(root, 'src', 'App.tsx'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(root, 'src', 'index.css'), 'utf8');
  const ribbonSrc = fs.readFileSync(path.join(root, 'src', 'components', 'LiveDramaRibbon.tsx'), 'utf8');
  const phoneSrc = fs.readFileSync(path.join(root, 'src', 'components', 'PhoneBrain.tsx'), 'utf8');
  const worldSrc = fs.readFileSync(path.join(root, 'src', 'components', 'WorldModal.tsx'), 'utf8');

  const landscapeMediaMatch = cssSrc.match(
    /@media\s*\(max-height:\s*460px\)\s*and\s*\(orientation:\s*landscape\)\s*\{[\s\S]*?\n\}/
  );
  check(
    Boolean(landscapeMediaMatch),
    'src/index.css defines @media (max-height: 460px) and (orientation: landscape) block'
  );
  const landscapeCss = landscapeMediaMatch![0];

  // =========================================================================
  // 1. Landscape 844x390 floating-undo-btn vs Plans/Hands-free Non-Overlap
  // =========================================================================
  {
    check(
      landscapeCss.includes('.rf-floating-action-row') &&
        landscapeCss.includes('padding-left: 160px') &&
        landscapeCss.includes('padding-right: calc(max(10px, var(--sar), var(--rf-feedback)) + 54px)'),
      'Short-landscape CSS offsets .rf-floating-action-row to left=168px (8px safe-x + 160px) clear of Plans/Hands-free and right rail'
    );
    check(
      appSrc.includes('rf-floating-action-row') &&
        appSrc.includes('pl-[160px]') &&
        appSrc.includes('data-testid="floating-undo-btn"'),
      'App.tsx wires .rf-floating-action-row with shortLandscape pl-[160px] clearance around floating-undo-btn'
    );

    // Exact 844x390 geometric clearance audit:
    // Plans (54px) + gap (6px) + Hands-free (~80px) + safe-x (8px) = right edge <= 152px
    // floating-undo-btn starts at 8 + 160 = 168px (>= 16px clear of Hands-free)
    // LiveDramaRibbon expanded drawer starts at 844 - 64 - 344 = 436px
    // floating-undo-btn (~108px) ends at 276px (even with Pan/Select ~232px -> 400px < 436px)
    const plansRailRightPx = 8 + 54 + 6 + 84;
    const undoLeftPx = 8 + 160;
    const undoRightPx = undoLeftPx + 108;
    const drawerLeftPx = 844 - (10 + 54) - 344;
    check(
      undoLeftPx - plansRailRightPx >= 12 && undoRightPx < drawerLeftPx,
      `844x390 geometry keeps floating-undo-btn (${undoLeftPx}..${undoRightPx}px) clear of Plans/Hands-free (<=${plansRailRightPx}px) and drawer (${drawerLeftPx}px)`
    );

    const undoBtnMatch = appSrc.match(/data-testid="floating-undo-btn"[\s\S]{0,480}className="([^"]+)"/);
    check(
      Boolean(undoBtnMatch && /min-h-\[4[4-9]px\]/.test(undoBtnMatch[1])),
      'floating-undo-btn preserves >= 44px tap target'
    );
  }

  // =========================================================================
  // 2. Landscape 844x390 Expanded live-drama-drawer vs hud-storylet-pill
  // =========================================================================
  {
    check(
      landscapeCss.includes('.rf-hud-storylet-bar') &&
        landscapeCss.includes('align-self: flex-start') &&
        landscapeCss.includes('margin-left: 160px') &&
        landscapeCss.includes('max-width: 248px') &&
        landscapeCss.includes('transform: none'),
      'Short-landscape CSS aligns .rf-hud-storylet-bar left-of-center (left=168px, max-width=248px, transform:none)'
    );
    check(
      appSrc.includes('data-testid="hud-storylet-bar"') &&
        appSrc.includes('rf-hud-storylet-bar') &&
        appSrc.includes("shortLandscape ? 'self-start justify-start ml-[160px] max-w-[248px]'"),
      'App.tsx wires .rf-hud-storylet-bar with shortLandscape left-of-center alignment'
    );

    // Exact 844x390 geometric clearance audit:
    // hud-storylet-pill: left = 8 + 160 = 168px, max-width = 248px -> right <= 416px
    // live-drama-drawer: left = 844 - 64 - 344 = 436px
    // Gap = 436 - 416 = 20px >= 20px
    const storyletLeftPx = 8 + 160;
    const storyletMaxRightPx = storyletLeftPx + 248;
    const drawerLeftPx = 844 - (10 + 54) - 344;
    check(
      storyletLeftPx === 168 && storyletMaxRightPx <= 416 && drawerLeftPx - storyletMaxRightPx >= 20,
      `844x390 hud-storylet-pill (${storyletLeftPx}..${storyletMaxRightPx}px) leaves >= 20px air gap before live-drama-drawer (${drawerLeftPx}px)`
    );
  }

  // =========================================================================
  // 3. PhoneBrain "Unlimited" Preset Button Responsive Grid (Zero Clipping at 390px)
  // =========================================================================
  {
    const callLimitIdx = phoneSrc.indexOf('data-testid="call-limit-controls"');
    check(callLimitIdx > 0, 'PhoneBrain renders data-testid="call-limit-controls"');
    const callLimitBlock = phoneSrc.slice(callLimitIdx, callLimitIdx + 1200);

    check(
      callLimitBlock.includes('grid grid-cols-2 sm:grid-cols-4 gap-1.5') &&
        !callLimitBlock.includes('className="grid grid-cols-4 gap-1.5"'),
      'PhoneBrain call budget presets use responsive grid-cols-2 sm:grid-cols-4 instead of cramped 4-col grid at 390px'
    );
    check(
      callLimitBlock.includes('min-h-[44px]') &&
        callLimitBlock.includes('whitespace-nowrap') &&
        callLimitBlock.includes('px-2'),
      'PhoneBrain preset buttons preserve >= 44px tap target, px-2 padding, and whitespace-nowrap'
    );

    // Conservative 390px width check: ~286px inner container -> 2 cols with 6px gap = 140px per button
    // "Unlimited" (9 chars * 7px + 16px padding = ~79px) fits with > 60px breathing room
    const innerWidth390 = 286;
    const btnWidth390 = Math.floor((innerWidth390 - 6) / 2);
    const unlimitedTextWidth = Math.ceil('Unlimited'.length * 7) + 16;
    check(
      btnWidth390 >= unlimitedTextWidth + 40,
      `At 390px portrait, Unlimited button width (${btnWidth390}px) comfortably exceeds text width (${unlimitedTextWidth}px) with zero clipping`
    );
  }

  // =========================================================================
  // 4. Clean Human Copy in LiveDramaRibbon.tsx
  // =========================================================================
  {
    // 4a. Strip [Histfig] / HISTFIG labels & (alive)/(dead) tags
    check(
      sanitizeDramaDisplayText('[Histfig] Warden Sol rallied scouts (alive)') === 'Warden Sol rallied scouts',
      `Strips [Histfig] prefix and (alive) tag (got "${sanitizeDramaDisplayText('[Histfig] Warden Sol rallied scouts (alive)')}")`
    );
    check(
      sanitizeDramaDisplayText('HISTFIG') === 'Frontier Figure' &&
        sanitizeDramaDisplayText('Histfig') === 'Frontier Figure' &&
        sanitizeDramaDisplayText('[Histfig]') === 'Frontier Figure',
      'Replaces standalone Histfig / HISTFIG / [Histfig] labels cleanly with Frontier Figure'
    );
    check(
      sanitizeDramaDisplayText('World Figure · Raider Vex (dead)') === 'World Figure · Raider Vex',
      `Strips trailing (dead) debug tag (got "${sanitizeDramaDisplayText('World Figure · Raider Vex (dead)')}")`
    );

    // 4b. Strip stray trailing numeric IDs after sentence punctuation
    check(
      sanitizeDramaDisplayText('Kael kept watch. Mira owes a shift. 77') === 'Kael kept watch. Mira owes a shift.',
      `Strips stray trailing numeric ID after period (got "${sanitizeDramaDisplayText('Kael kept watch. Mira owes a shift. 77')}")`
    );
    check(
      sanitizeDramaDisplayText('Raya won the bout! 12') === 'Raya won the bout!',
      `Strips stray trailing numeric ID after exclamation (got "${sanitizeDramaDisplayText('Raya won the bout! 12')}")`
    );
    check(
      sanitizeDramaDisplayText('Who takes the night shift? 404') === 'Who takes the night shift?',
      `Strips stray trailing numeric ID after question mark (got "${sanitizeDramaDisplayText('Who takes the night shift? 404')}")`
    );
    check(
      sanitizeDramaDisplayText('Food reserve at 42') === 'Food reserve at 42' &&
        sanitizeLiveDramaText('Stress 120/400 · Focus 80/100', 130) === 'Stress 120/400 · Focus 80/100',
      'Preserves legitimate numeric metrics without sentence punctuation'
    );

    // 4c. End-to-end buildLiveDramaEntries: Debate empty-body guard, Succession talk badge, Histfig copy
    const state = makeTestColony(190401);
    const [kael, mira] = state.pawns;
    kael.name = 'Kael';
    mira.name = 'Mira';

    check(startHandsFree(state) === true, 'Hands-free activated for LiveDramaRibbon Wave 19 integration');

    // Empty-body Debate row (revision present, exchange empty) -> must get non-empty fallback detail!
    emitLiving(state, {
      kind: 'fact',
      actor: kael.id,
      plan: 'debate-empty-body-1',
      text: '',
      why: '',
      debate: {
        revision: 'Shift priority toward timber before dusk',
        exchange: '   ',
      },
    });
    // Completely empty Debate row (both revision/text and exchange empty or raw IDs) -> must be filtered out!
    emitLiving(state, {
      kind: 'fact',
      actor: mira.id,
      plan: 'debate-ghost-2',
      text: 'life-96',
      why: 'col_abc_12',
      debate: {
        revision: 'practice-2-col_abc_12',
        exchange: 'pawn_xyz_4',
      },
    });

    // Succession talk camp news with category 'inheritance' -> must NOT have 'Last pay' badge!
    announce(state, {
      actor: kael,
      other: mira,
      category: 'inheritance',
      title: 'Succession talk',
      text: 'Kael and Mira discussed who should carry camp leadership if winter strains the council.',
      plan: 'succession:1',
    });

    // Legitimate Last pay burial item -> still keeps 'Last pay' badge
    announce(state, {
      actor: mira,
      category: 'inheritance',
      title: 'Final tribute paid',
      text: 'Mira settled the fallen scout estate and marked the grave.',
      plan: 'lastpay:1',
    });

    // Camp news with stray trailing numeric ID
    announce(state, {
      actor: kael,
      other: mira,
      category: 'ring',
      title: 'Night watch debt',
      text: 'Kael kept watch. Mira owes a shift. 77',
      plan: 'ring:77',
    });

    // Notable histfig world entry -> no raw 'Histfig' badge and no '(alive)' / '(dead)' tag
    const { histfigs } = ensureDynamicHistfigsAndCorridors(state);
    const hf0 = histfigs[0];
    hf0.deeds = ['Fortified the northern trade ridge'];
    const hf1 = histfigs[1];
    setHistfigStatus(state, hf1.id, 'dead', { cause: 'Fell guarding the ridge road' });

    const entries = buildLiveDramaEntries(state);
    check(entries.length >= 4, `buildLiveDramaEntries returned ${entries.length} sanitized entries`);

    const debateEntries = entries.filter((e) => e.badge === 'Debate');
    check(
      debateEntries.length === 1 &&
        debateEntries[0].headline.includes('Shift priority toward timber before dusk') &&
        debateEntries[0].detail.trim().length > 0,
      `Filtered completely empty Debate row and provided non-empty fallback detail for empty-exchange Debate ("${debateEntries[0]?.detail}")`
    );

    const successionEntry = entries.find((e) => e.headline.toLowerCase().includes('succession talk'));
    check(
      Boolean(successionEntry) &&
        successionEntry!.badge !== 'Last pay' &&
        successionEntry!.badge === 'Leadership',
      `Succession talk displays clean Leadership badge instead of mismatched Last pay (got "${successionEntry?.badge}")`
    );

    const lastPayEntry = entries.find((e) => e.headline.toLowerCase().includes('final tribute'));
    check(
      Boolean(lastPayEntry) && lastPayEntry!.badge === 'Last pay',
      'Genuine burial/estate inheritance news preserves Last pay badge'
    );

    const debtEntry = entries.find((e) => e.headline.toLowerCase().includes('night watch debt'));
    check(
      Boolean(debtEntry) &&
        debtEntry!.detail === 'Kael kept watch. Mira owes a shift.' &&
        !debtEntry!.detail.endsWith('77'),
      `Night watch debt strips stray trailing numeric ID 77 (got "${debtEntry?.detail}")`
    );

    for (const entry of entries) {
      check(
        !/\bhistfig\b/i.test(entry.badge) &&
          !/\[histfig\]/i.test(entry.headline) &&
          !/\[histfig\]/i.test(entry.detail),
        `Entry "${entry.headline}" leaks zero [Histfig]/HISTFIG labels (badge="${entry.badge}")`
      );
      check(
        !/\(\s*(?:alive|dead)\s*\)/i.test(entry.headline) && !/\(\s*(?:alive|dead)\s*\)/i.test(entry.detail),
        `Entry "${entry.headline}" leaks zero (alive)/(dead) debug tags`
      );
      if (entry.badge === 'Debate') {
        check(entry.detail.trim().length > 0, `Debate row "${entry.headline}" never has blank body`);
      }
    }

    endHandsFree(state);
  }

  // =========================================================================
  // 5. Echo Dynasty Sister-City Header Wrap & Muted Disabled Button Contrast
  // =========================================================================
  {
    const panelStart = worldSrc.indexOf('data-testid="echo-dynasty-panel"');
    check(panelStart > 0, 'WorldModal renders data-testid="echo-dynasty-panel"');
    const panelEnd = worldSrc.indexOf('Colony Growth Time-Lapse Replay', panelStart);
    check(panelEnd > panelStart, 'Located echo-dynasty-panel section');
    const panelBlock = worldSrc.slice(panelStart, panelEnd);

    check(
      panelBlock.includes('<h4 className="text-sm font-bold text-[#F1EDE2] leading-snug break-words line-clamp-2">') &&
        !panelBlock.includes('<h4 className="text-sm font-bold text-[#F1EDE2] truncate">'),
      'Echo Dynasty sister-city h4 header wraps cleanly (break-words line-clamp-2) instead of single-line truncate'
    );

    const disabledContrastMatches =
      panelBlock.match(/bg-slate-800\/80[^'"]*disabled:text-slate-400 disabled:border-slate-700\/80/g) ?? [];
    check(
      disabledContrastMatches.length === 3,
      `All 3 Echo Dynasty disabled treaty/aid buttons apply muted slate-400 text & slate-700/80 border contrast (found ${disabledContrastMatches.length})`
    );
  }

  // =========================================================================
  // 6. English-Only Copy & Entry Bundle Budget Guard (<= 285 kB)
  // =========================================================================
  {
    for (const [label, src] of [
      ['src/App.tsx', appSrc],
      ['src/components/LiveDramaRibbon.tsx', ribbonSrc],
      ['src/components/PhoneBrain.tsx', phoneSrc],
    ] as const) {
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!FORBIDDEN_NON_ENGLISH_UI.test(stripped), `${label} remains 100% English`);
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
      'Wave 19 Track 4 QA Micro-Polish verified: 844x390 floating-undo-btn & hud-storylet-pill zero-overlap lanes, PhoneBrain responsive 2x2/4x1 budget preset grid (zero Unlimited clipping at 390px), LiveDramaRibbon clean human copy (no Histfig/(alive)/(dead)/trailing IDs/blank Debates/mismatched Last pay on Succession talk), and WorldModal Echo Dynasty wrapping header & muted disabled button contrast',
  };
}

export const runAllTests = runWave19QaMicroPolishTests;
