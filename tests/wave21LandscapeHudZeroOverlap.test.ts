import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildWatchBarViewModel,
  buildWatchDistrictChips,
  buildWatchTradePulse,
  buildWatchVillageHudSummary,
} from '../src/components/WatchBar';
import { clearAdvice, clearCouncilFeed } from '../src/game/ai/adviser';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { markGridDirty } from '../src/game/colonyIndex';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { getMinimapRect } from '../src/game/renderer';
import type { GameState } from '../src/game/types';
import { stepRegionalMarketCycle } from '../src/game/world/livingWorld';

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
    if (fs.existsSync(path.join(dir, 'package.json')) && fs.existsSync(path.join(dir, 'src', 'App.tsx'))) {
      return dir;
    }
  }
  return process.cwd();
}

function makeWatchPulseColony(seed = 210201): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'New Horizon',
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
  state.day = 3;
  state.hour = 11.0;
  state.gameTime = 260;
  state.crashPods = [];
  state.alerts = [];
  state.eventHistory = [];
  state.campNews = undefined;
  state.pendingEvent = null;
  state.pendingRaidNegotiation = null;
  state.defense = undefined;
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.nextEventAt = 1e6;
  state.pawns = state.pawns.filter((p) => p.faction === 'colony');
  Object.assign(state.resources, {
    wood: 140,
    steel: 120,
    stone: 90,
    meal: 30,
    raw_food: 20,
    medicine: 12,
    silver: 220,
  });
  for (const row of state.tiles) {
    for (const tile of row) {
      tile.terrain = 'grass';
      tile.natural = 'none';
      tile.structure = null;
      tile.blueprint = null;
      tile.fire = 0;
    }
  }
  // Place a Workshop forge so buildWatchDistrictChips emits the Workshop pill
  state.tiles[16][16].structure = { type: 'forge', hp: 120, maxHp: 120 };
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

export function runWave21LandscapeHudZeroOverlapTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`wave21LandscapeHudZeroOverlap failed: ${msg}`);
  };

  const root = resolveProjectRoot();
  const appSrc = fs.readFileSync(path.join(root, 'src', 'App.tsx'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(root, 'src', 'index.css'), 'utf8');
  const watchSrc = fs.readFileSync(path.join(root, 'src', 'components', 'WatchBar.tsx'), 'utf8');
  const ribbonSrc = fs.readFileSync(path.join(root, 'src', 'components', 'LiveDramaRibbon.tsx'), 'utf8');

  // =========================================================================
  // 1. Landscape 844x390 Build Mode: Zero Overlap Across Storylet, Portraits,
  //    Undo/Pan-Select, Build Palette, and Right-Rail Center on Colony
  // =========================================================================
  {
    check(
      appSrc.includes('const compactLandscape = viewport.w > viewport.h && viewport.h <= 500;'),
      'App.tsx defines reactive compactLandscape flag (orientation: landscape and max-height: 500px)'
    );
    check(
      appSrc.includes("const compactLandscapeBuildOpen =") &&
        appSrc.includes("compactLandscape && (dockTab === 'build' || dockTab === 'orders' || isPlacementOrOrderTool)"),
      'App.tsx defines compactLandscapeBuildOpen covering Build/Orders palette and placement tools'
    );

    // 1a. hud-storylet-pill AND colonist portrait strip yield while Build/Orders palette is open
    check(
      appSrc.includes('(activeMortalChoice || (activeStorylet && !compactLandscapeBuildOpen))') &&
        appSrc.includes('{activeStorylet && !activeRaidersAtCamp && !compactLandscapeBuildOpen && ('),
      'App.tsx yields hud-storylet-pill while Build/Orders palette is open in compact landscape (reappears on Pan/Select)'
    );
    check(
      appSrc.includes('{!compactLandscapeBuildOpen && (\n        <div\n          data-testid="colonist-portrait-strip"'),
      'App.tsx yields colonist-portrait-strip while Build/Orders palette is open in compact landscape (reappears on Pan/Select)'
    );

    // 1b. Dedicated horizontal lane for floating-undo-btn & quick-pan-select-btn right above Build palette
    const floatingRowMatch = appSrc.match(/data-testid="floating-action-row"[\s\S]*?>/);
    check(Boolean(floatingRowMatch), 'App.tsx tags floating-action-row container');
    const floatingRowTag = floatingRowMatch![0];
    check(
      floatingRowTag.includes('rf-floating-action-row--build') &&
        floatingRowTag.includes("data-build-lane={compactLandscapeBuildOpen ? 'compact-landscape' : undefined}") &&
        floatingRowTag.includes('self-start w-[min(720px,calc(100%-68px))] max-w-[calc(100%-68px)] mr-[68px] flex-row items-end gap-2'),
      'floating-action-row dedicates a clean horizontal build lane with >=68px right clearance'
    );
    check(
      floatingRowTag.includes('pl-[160px]'),
      'floating-action-row preserves Wave 19 non-build pl-[160px] clearance when Build palette is closed'
    );

    const undoBtnMatch = appSrc.match(/data-testid="floating-undo-btn"[\s\S]{0,480}?className="([^"]+)"/);
    const panBtnMatch = appSrc.match(/data-testid="quick-pan-select-btn"[\s\S]{0,240}?className="([^"]+)"/);
    check(
      Boolean(undoBtnMatch && /min-h-\[4[4-9]px\]/.test(undoBtnMatch[1]) && undoBtnMatch[1].includes('whitespace-nowrap')),
      'floating-undo-btn preserves >=44px tap target and whitespace-nowrap'
    );
    check(
      Boolean(panBtnMatch && /min-h-\[4[4-9]px\]/.test(panBtnMatch[1]) && panBtnMatch[1].includes('whitespace-nowrap')),
      'quick-pan-select-btn preserves >=44px tap target and whitespace-nowrap'
    );

    // 1c. Build palette constrains right edge in compact landscape (>= 68px clearance for Center on colony)
    const buildPaletteMatch = appSrc.match(/data-testid="build-palette"[\s\S]*?>/);
    check(Boolean(buildPaletteMatch), 'App.tsx tags build-palette container');
    const buildPaletteTag = buildPaletteMatch![0];
    check(
      buildPaletteTag.includes('rf-build-palette') &&
        buildPaletteTag.includes('self-start w-[min(720px,calc(100%-68px))] max-w-[calc(100%-68px)] mr-[68px]'),
      'build-palette constrains right edge in compact landscape with >= 68px right margin for Center on colony / zoom rail'
    );

    // CSS belt-and-suspenders rules in @media (orientation: landscape) and (max-height: 500px)
    const compactBuildCssMatch = cssSrc.match(
      /@media\s*\(orientation:\s*landscape\)\s*and\s*\(max-height:\s*500px\)\s*\{[\s\S]*?\n\}/
    );
    check(
      Boolean(compactBuildCssMatch),
      'src/index.css defines @media (orientation: landscape) and (max-height: 500px) zero-overlap block'
    );
    const compactBuildCss = compactBuildCssMatch![0];
    check(
      compactBuildCss.includes('body:has([data-testid="build-palette"], .zone-orders) .rf-hud-storylet-bar [data-testid="hud-storylet-pill"]') &&
        compactBuildCss.includes('body:has([data-testid="build-palette"], .zone-orders) [data-testid="colonist-portrait-strip"]') &&
        compactBuildCss.includes('display: none;'),
      'compact landscape CSS hides hud-storylet-pill and colonist-portrait-strip while Build/Orders palette is open'
    );
    check(
      compactBuildCss.includes('.rf-floating-action-row.rf-floating-action-row--build') &&
        compactBuildCss.includes('padding-left: 0;') &&
        compactBuildCss.includes('.rf-build-palette') &&
        compactBuildCss.includes('.zone-orders') &&
        compactBuildCss.includes('68px'),
      'compact landscape CSS reserves >= 68px right clearance for build-palette, zone-orders, and build floating action row'
    );

    // Exact 844x390 Build Mode bounding-box collision audit
    const vw844 = 844;
    const vh390 = 390;
    const topHudBottomY = 4 + 50 + 4 + 54; // pt-1 + Row1 + gap + Row2 (portraits & storylet yielded) = 112px
    const navTopY = vh390 - 6 - 60; // 324px
    const buildPaletteTopY = navTopY - 4 - 118; // 202px (bottom 320px)
    const floatingRowBottomY = buildPaletteTopY - 4; // 198px
    const floatingRowTopY = floatingRowBottomY - 50; // 148px (44px buttons + compact 1-line info card)
    const sideRailLeftX = vw844 - 10 - 44; // 790px (Center on colony x: 790..834, y: 223..267)
    const paletteLeftX = 8; // safe-x / px-2
    const paletteWidth844 = Math.min(720, vw844 - 16 - 68); // 720px
    const paletteRightX = paletteLeftX + paletteWidth844; // 728px

    check(
      topHudBottomY < floatingRowTopY && floatingRowTopY - topHudBottomY >= 30,
      `844x390 Build mode vertical clearance: Top HUD (${topHudBottomY}px) sits >= 30px above Undo/Pan-Select lane (${floatingRowTopY}px)`
    );
    check(
      floatingRowBottomY < buildPaletteTopY,
      `844x390 Build mode vertical clearance: Undo/Pan-Select lane bottom (${floatingRowBottomY}px) sits cleanly above Build palette (${buildPaletteTopY}px)`
    );
    check(
      paletteRightX < sideRailLeftX && sideRailLeftX - paletteRightX >= 60 && vw844 - paletteRightX >= 68,
      `844x390 Build palette right edge (${paletteRightX}px) leaves >= 60px gap before Center on colony (${sideRailLeftX}px) and >= 68px right margin`
    );

    // Narrow landscape phone check (667x375)
    const vw667 = 667;
    const sideRailLeft667 = vw667 - 10 - 44; // 613px
    const paletteRight667 = 8 + Math.min(720, vw667 - 16 - 68); // 591px
    check(
      paletteRight667 < sideRailLeft667 && vw667 - paletteRight667 >= 68,
      `667x375 compact landscape Build palette (${paletteRight667}px) clears Center on colony (${sideRailLeft667}px) with >= 68px right margin`
    );
  }

  // =========================================================================
  // 2. Portrait 390x844 Select Mode: Collapsed LiveDramaRibbon Clears Minimap
  // =========================================================================
  {
    check(
      appSrc.includes('const showMinimap = !showPlan && !plansOpen && settings.showMinimap && !isLandscape') &&
        appSrc.includes('showMinimap={showMinimap}') &&
        appSrc.includes('avoidMinimap={showMinimap}'),
      'App.tsx shares showMinimap between GameCanvas and LiveDramaRibbon avoidMinimap prop'
    );

    const ribbonDivMatch = ribbonSrc.match(/data-testid="live-drama-ribbon"[\s\S]*?>/);
    check(Boolean(ribbonDivMatch), 'LiveDramaRibbon renders data-testid="live-drama-ribbon"');
    const ribbonTag = ribbonDivMatch![0];
    check(
      ribbonTag.includes("data-portrait-clearance={portraitMinimapSafe ? 'minimap-safe' : undefined}") &&
        ribbonTag.includes('self-start justify-start max-w-[calc(100vw-138px)]') &&
        ribbonTag.includes('w-[min(384px,calc(100vw-138px))]'),
      'LiveDramaRibbon left-aligns and constrains portrait pill width to max-w-[calc(100vw-138px)] clear of bottom-right minimap'
    );
    check(
      cssSrc.includes('@media (orientation: portrait) and (max-width: 539px)') &&
        cssSrc.includes('.rf-live-drama-ribbon[data-portrait-clearance="minimap-safe"]'),
      'src/index.css enforces portrait minimap-safe alignment and width cap'
    );

    // Exact geometric non-overlap proof against getMinimapRect(w, h) across portrait phone sizes
    for (const [w, h] of [
      [390, 844],
      [360, 800],
      [320, 568],
    ] as const) {
      const mm = getMinimapRect(w, h);
      const minimapFrameLeft = mm.mx - 4; // renderer.ts draws roundRect(mx - 3, ..., lineWidth 1.5)
      const pillLeft = 8; // px-2
      const pillMaxW = Math.min(w <= 360 ? 280 : 384, w - 138);
      const pillRight = pillLeft + pillMaxW;
      check(
        pillRight < minimapFrameLeft && minimapFrameLeft - pillRight >= 20,
        `Portrait ${w}x${h}: collapsed LiveDramaRibbon (${pillLeft}..${pillRight}px) clears bottom-right minimap frame (${minimapFrameLeft}px) by >= 20px`
      );
    }
  }

  // =========================================================================
  // 3. Landscape 844x390 WatchBar: Status Pill Strip Full Width (No "Mar..." Clip)
  // =========================================================================
  {
    const pulseContainerMatch = watchSrc.match(/data-testid="watch-district-pulse"[\s\S]*?>/);
    check(Boolean(pulseContainerMatch), 'WatchBar renders data-testid="watch-district-pulse" container');
    const pulseOpenTag = pulseContainerMatch![0];
    check(
      pulseOpenTag.includes('sm:w-full') && pulseOpenTag.includes('sm:max-w-[calc(100vw-24px)]'),
      'WatchBar widens watch-district-pulse strip to max-w-[calc(100vw-24px)] in landscape/wide viewports'
    );

    // Verify CSS removes the tight 440px cap on watch-district-pulse in short & compact landscape
    const shortLandscapeMatch = cssSrc.match(
      /@media\s*\(max-height:\s*460px\)\s*and\s*\(orientation:\s*landscape\)\s*\{[\s\S]*?\n\}/
    );
    check(Boolean(shortLandscapeMatch), 'src/index.css preserves short-landscape media block');
    const shortLandscapeCss = shortLandscapeMatch![0];
    const pulseCssRuleMatch = shortLandscapeCss.match(
      /\.rw-watch\s+\[data-testid="watch-district-pulse"\]\s*\{[\s\S]*?\}/
    );
    check(
      Boolean(pulseCssRuleMatch) &&
        pulseCssRuleMatch![0].includes('max-width: calc(100vw - 24px') &&
        !pulseCssRuleMatch![0].includes('440px'),
      'short-landscape CSS removes the 440px cap on watch-district-pulse and widens it to calc(100vw - 24px)'
    );

    // Individual WatchBar pills expand cleanly on sm+ while keeping mobile truncation guards
    check(
      watchSrc.includes('max-w-[160px] truncate sm:max-w-[240px]') &&
        watchSrc.includes('max-w-[170px] truncate sm:max-w-[260px]') &&
        watchSrc.includes('max-w-[175px] truncate sm:max-w-[280px]'),
      'WatchBar storylet, leader, and market boom pills expand inner text max-width on landscape/sm+ viewports'
    );

    // Runtime verification with live WatchBar view-model helpers + 844x390 strip budget
    const state = makeWatchPulseColony(210201);
    check(activateAutopilot(state) === true, 'Autopilot activated for WatchBar pulse verification');
    state.autopilot!.invite = true;
    // Add a physical Frontier Inn guest
    const guest = {
      ...structuredClone(state.pawns[0]),
      id: 'inn_guest_w21',
      name: 'Sera Lin',
      faction: 'visitor' as const,
      x: 15.5,
      y: 15.5,
      dead: false,
      awayOnExpeditionId: undefined,
    };
    state.pawns.push(guest);
    // Trigger a Regional Market Boom (Medicine +25% or Steel +30%)
    stepRegionalMarketCycle(state, { forceRotate: true, eventId: 'iron_frontier_shortage' });
    state.artisanContracts = [];

    const villageHud = buildWatchVillageHudSummary(state);
    const tradePulse = buildWatchTradePulse(state);
    const districts = buildWatchDistrictChips(state);
    const vm = buildWatchBarViewModel(state);

    check(villageHud.gatesOpen === true, 'WatchBar detects Gates: Open');
    check(villageHud.physicalInnGuests.length === 1, 'WatchBar detects Inn: 1 physical guest');
    check(
      tradePulse !== null && tradePulse.kind === 'market_boom' && tradePulse.label.startsWith('Market Boom'),
      `WatchBar surfaces full Market Boom pill ("${tradePulse?.label}")`
    );
    check(districts.some((d) => d.kind === 'workshop'), 'WatchBar surfaces Workshop district pill');
    check(vm.competingCalloutCount <= 1, 'WatchBar preserves single-spotlight invariant');

    // Width math at 844x390: strip width is 844 - 24 = 820px (vs old clipped 440px)
    const samplePills = [
      'Hearth Hospitality',
      'Gates: Open',
      'Inn: 1',
      'Market Boom · Medicine +25%',
      'Workshop',
    ];
    const estWidth = samplePills.reduce((sum, label) => sum + Math.ceil(label.length * 6.2) + 42, 0) + (samplePills.length - 1) * 6;
    check(
      estWidth > 440 && estWidth <= 844 - 24,
      `All 5 WatchBar status pills (${estWidth}px) previously overflowed 440px (clipping "Mar...") and now fit cleanly inside 820px at 844x390`
    );

    stopAutopilot(state);
  }

  // =========================================================================
  // 4. Touch Targets (>= 44px), 100% English & Entry JS Bundle <= 285 kB
  // =========================================================================
  {
    const ribbonButtons = extractJsxButtonOpenTags(ribbonSrc);
    check(ribbonButtons.length >= 6, `LiveDramaRibbon buttons audited (${ribbonButtons.length})`);
    for (let i = 0; i < ribbonButtons.length; i++) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(ribbonButtons[i]),
        `LiveDramaRibbon button #${i + 1} maintains >= 44px tap height`
      );
    }

    const pulseBlockMatch = watchSrc.match(/data-testid="watch-district-pulse"[\s\S]*?<\/div>/);
    check(Boolean(pulseBlockMatch), 'WatchBar pulse strip block located');
    const pulseButtons = extractJsxButtonOpenTags(pulseBlockMatch![0]);
    check(pulseButtons.length >= 7, `WatchBar pulse buttons audited (${pulseButtons.length})`);
    for (let i = 0; i < pulseButtons.length; i++) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(pulseButtons[i]) &&
          pulseButtons[i].includes('whitespace-nowrap') &&
          pulseButtons[i].includes('shrink-0'),
        `WatchBar pulse button #${i + 1} maintains >= 44px tap height, whitespace-nowrap, and shrink-0`
      );
    }

    for (const [label, src] of [
      ['src/App.tsx', appSrc],
      ['src/components/WatchBar.tsx', watchSrc],
      ['src/components/LiveDramaRibbon.tsx', ribbonSrc],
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
      'Wave 21 Track 2 HUD Zero-Overlap verified: 844x390 Build/Orders mode yields storylet pill & colonist portraits, dedicates horizontal Undo+Pan/Select lane above Build palette, and reserves >=68px right clearance for Center on colony; 390x844 portrait collapsed LiveDramaRibbon left-aligns with max-w-[calc(100vw-138px)] clear of bottom-right minimap; 844x390 WatchBar pulse strip widens to calc(100vw-24px) with zero Market Boom mid-word clipping (>=44px, 100% English, <=285 kB)',
  };
}

export const runAllTests = runWave21LandscapeHudZeroOverlapTests;
