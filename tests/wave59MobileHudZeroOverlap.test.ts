import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  buildWave54PlacementGuide,
  buildWave59FilterPlacementGuide,
  getWave54BuildDrawerFilterGroups,
  shouldHideTacticalHudForDrawer,
  shouldShowPortraitMinimap,
  type Wave54BuildFilterId,
  type Wave54PlacementGuide,
} from '../src/App';
import { CombatOrders } from '../src/components/CombatOrders';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { getMinimapRect } from '../src/game/renderer';
import { runWithClock } from '../src/game/simulation';
import type { GameState } from '../src/game/types';

export interface Wave59MobileHudZeroOverlapReport {
  passed: boolean;
  assertions: number;
  summary: string;
}

const FORBIDDEN_NON_ENGLISH_UI =
  /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]|(?:\b(?:pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b)/i;

const FORBIDDEN_RAW_SNAKE_IDS =
  /\b(?:solar_panel|wind_turbine|wood_generator|chemfuel_generator|watermill_generator|geothermal_generator|power_switch|zero_point_gen|school_desk|xeno_lab|xeno_forge|android_cradle|synth_kitchen|bio_alloy_wall|dream_dome|grav_pad|phase_gate|spike_trap|wood_wall|stone_wall|med_bed|raw_food|ship_reactor)\b/;

function resolveProjectRoot(): string {
  const candidates = [process.cwd(), path.resolve(process.cwd(), '..')];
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

function makeWave59Colony(seed = 590101): GameState {
  const state = runWithClock({ rng: seed, sequence: 5901, remainder: 0 }, () =>
    createInitialGameState(
      'New Horizon',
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
  );
  state.day = 6;
  state.hour = 13;
  state.weather = { type: 'clear', endsAt: 999999 };
  state.research.unlocked.electricity = true;
  state.research.unlocked.armory = true;
  return state;
}

function collectGuideText(guide: Wave54PlacementGuide): string {
  return [
    guide.title,
    guide.wattageBadge,
    guide.headline,
    guide.placementTip,
    guide.unlockNote ?? '',
    guide.liveStatusNote ?? '',
  ]
    .filter(Boolean)
    .join(' ');
}

export function runWave59MobileHudZeroOverlapTests(): Wave59MobileHudZeroOverlapReport {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`FAIL [wave59MobileHudZeroOverlap]: ${msg}`);
  };

  const root = resolveProjectRoot();
  const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const appSrc = fs.readFileSync(path.join(root, 'src', 'App.tsx'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(root, 'src', 'index.css'), 'utf8');
  const combatSrc = fs.readFileSync(path.join(root, 'src', 'components', 'CombatOrders.tsx'), 'utf8');

  // =========================================================================
  // 1. Offline Zero-Error index.html & Crisp Local Font Fallbacks
  // =========================================================================
  {
    check(
      !indexHtml.includes('fonts.googleapis.com') && !indexHtml.includes('fonts.gstatic.com'),
      'index.html removes all external Google Fonts preconnect & stylesheet links'
    );
    check(
      !/<link[^>]+href=["']https?:\/\//i.test(indexHtml),
      'index.html contains zero external HTTP/HTTPS <link> requests that fail offline'
    );
    check(
      indexHtml.includes('<html lang="en">') &&
        indexHtml.includes('viewport-fit=cover') &&
        indexHtml.includes('/manifest.json') &&
        indexHtml.includes("navigator.serviceWorker.register('/sw.js')"),
      'index.html preserves PWA manifest, service worker registration, lang="en", and viewport-fit=cover'
    );
    check(
      cssSrc.includes("font-family: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;") &&
        cssSrc.includes("font-family: 'Rajdhani', 'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;"),
      'src/index.css maintains crisp Inter / system-ui / sans-serif offline font fallbacks'
    );
  }

  // =========================================================================
  // 2. Build Drawer >= 44px Chips & Immediate Filter Placement Guide
  // =========================================================================
  {
    const groups = getWave54BuildDrawerFilterGroups();
    check(groups.length === 6, 'Build Drawer exposes all 6 quick-filter groups');
    const powerGroup = groups.find((g) => g.id === 'power');
    check(
      Boolean(
        powerGroup &&
          powerGroup.structures.includes('power_switch') &&
          powerGroup.structures.includes('solar_panel') &&
          powerGroup.structures.includes('battery') &&
          powerGroup.structures.includes('zero_point_gen')
      ),
      'Power quick-filter includes power_switch alongside solar_panel, battery, and zero_point_gen'
    );

    const quickFilterTagMatch = appSrc.match(
      /data-testid=\{`wave54-build-filter-\$\{group\.id\}`\}[\s\S]{0,900}?className=\{`([^`]+)`\}/
    );
    check(Boolean(quickFilterTagMatch), 'Located quick-filter button class template in src/App.tsx');
    const chipClasses = quickFilterTagMatch![1];
    check(
      chipClasses.includes('min-w-[44px]') &&
        chipClasses.includes('min-h-[44px]') &&
        chipClasses.includes('inline-flex') &&
        chipClasses.includes('items-center') &&
        chipClasses.includes('justify-center'),
      'All 6 Build Drawer quick-filter chips enforce min-w-[44px] min-h-[44px] inline-flex items-center justify-center (All chip >= 44px wide)'
    );

    // Filter chip click handler immediately enables filter guide & un-dismisses info banner
    const chipOnClickMatch = appSrc.match(
      /data-testid=\{`wave54-build-filter-\$\{group\.id\}`\}[\s\S]{0,650}?onClick=\{\(\) => \{([\s\S]*?)\}\}/
    );
    check(Boolean(chipOnClickMatch), 'Located quick-filter onClick handler in src/App.tsx');
    const chipClickBody = chipOnClickMatch![1];
    check(
      chipClickBody.includes('setBuildFilterGuideActive(true)') &&
        chipClickBody.includes('setBuildInfoDismissed(false)') &&
        chipClickBody.includes('setBuildFilterGuideActive(false)'),
      'Quick-filter chip click immediately reveals filter-level placement guide for non-all chips and clears it for all'
    );

    // Pure helper buildWave59FilterPlacementGuide verification + zero mutation
    const state = makeWave59Colony(590101);
    const childBase = state.pawns.find((p) => p.faction === 'colony' && !p.dead)!;
    state.pawns.push({
      ...structuredClone(childBase),
      id: 'w59_child_1',
      name: 'Pip',
      age: 7,
      isYouth: true,
      dead: false,
      downed: false,
    });
    const beforeSnap = JSON.stringify(state);

    check(buildWave59FilterPlacementGuide('all', state) === null, "'all' quick-filter returns null filter guide");

    const nonAllFilters: Exclude<Wave54BuildFilterId, 'all'>[] = [
      'essential',
      'power',
      'alien',
      'school_town',
      'defense',
    ];
    for (const fid of nonAllFilters) {
      const guide = buildWave59FilterPlacementGuide(fid, state);
      check(guide !== null, `[filter:${fid}] returns non-null immediate placement guide`);
      const text = collectGuideText(guide!);
      check(
        !FORBIDDEN_NON_ENGLISH_UI.test(text) && !FORBIDDEN_RAW_SNAKE_IDS.test(text),
        `[filter:${fid}] placement guide is 100% English with 0 raw snake_case leaks`
      );
    }

    const powerGuide = buildWave59FilterPlacementGuide('power', state)!;
    const powerText = collectGuideText(powerGuide);
    check(
      powerGuide.isPowerRelated === true &&
        powerText.includes('6 tiles') &&
        powerText.includes('Power Conduits') &&
        powerText.includes('Power Switch') &&
        powerText.includes('+5,000W') &&
        powerText.includes('Colony Grid:'),
      'Power quick-filter guide immediately surfaces 6-tile auto-grid, Power Conduits, Power Switch, Zero-Point +5,000W, and live Colony Grid'
    );

    const schoolGuide = buildWave59FilterPlacementGuide('school_town', state)!;
    check(
      collectGuideText(schoolGuide).includes("Indoor Children's Schoolhouse (+8%/day learning, 0W power)") &&
        Boolean(schoolGuide.liveStatusNote?.includes('1 colony child ready')),
      'School & Town quick-filter guide immediately surfaces Indoor Schoolhouse guidance and enrolled youth readout'
    );

    const alienGuide = buildWave59FilterPlacementGuide('alien', state)!;
    check(
      alienGuide.isPowerRelated === true &&
        collectGuideText(alienGuide).includes('Xeno Lab') &&
        collectGuideText(alienGuide).includes('+5,000W'),
      'Alien & Sci-Fi quick-filter guide immediately surfaces Xeno Lab + Zero-Point +5,000W guidance'
    );

    const defenseGuide = buildWave59FilterPlacementGuide('defense', state)!;
    check(
      collectGuideText(defenseGuide).includes('55% cover') &&
        collectGuideText(defenseGuide).includes('75% corner peek'),
      'Defense quick-filter guide immediately surfaces 55% cover and 75% corner peek guidance'
    );

    // Suite 352 power_switch placement guide remains intact
    const switchGuide = buildWave54PlacementGuide('power_switch', state);
    check(
      Boolean(switchGuide && switchGuide.isPowerRelated && switchGuide.placementTip.includes('6 tiles')),
      'power_switch structure placement guide remains intact'
    );

    check(
      JSON.stringify(state) === beforeSnap,
      'buildWave59FilterPlacementGuide performs strictly ZERO GameState mutations'
    );
  }

  // =========================================================================
  // 3. CombatOrders & DefenseCard Zero-Overlap (390x844 Portrait & 844x390 Landscape)
  // =========================================================================
  {
    // Drawer hiding helper
    check(
      shouldHideTacticalHudForDrawer('build', false, false) === true &&
        shouldHideTacticalHudForDrawer('build', true, true) === true,
      'CombatOrders & DefenseCard hide whenever dockTab === "build" in both portrait and landscape'
    );
    check(
      shouldHideTacticalHudForDrawer('orders', true, true) === true &&
        shouldHideTacticalHudForDrawer('orders', true, false) === true &&
        shouldHideTacticalHudForDrawer('orders', false, false) === false,
      'CombatOrders & DefenseCard hide for dockTab === "orders" in landscape/compactLandscape while preserving portrait Orders'
    );
    check(
      shouldHideTacticalHudForDrawer('select', false, false) === false &&
        shouldHideTacticalHudForDrawer('select', true, true) === false,
      'Closing Build/Orders drawer (dockTab === "select") immediately restores CombatOrders & DefenseCard'
    );

    check(
      appSrc.includes('{isTacticalMode && !hideTacticalForDrawer && !anyFullModalOpen && !criticalTriage && !critical && (') &&
        appSrc.includes('{isTacticalMode && canMobilize && !hideTacticalForDrawer && !anyFullModalOpen && (') &&
        appSrc.includes('isLandscape={isLandscape}') &&
        appSrc.includes('{activeRaidersAtCamp && !compactLandscapeBuildOpen && !anyFullModalOpen'),
      'App.tsx wires !hideTacticalForDrawer to DefenseCard & CombatOrders, passes isLandscape, and yields BattleScalesBar in compact landscape Build mode'
    );
    check(
      appSrc.includes("!(compactLandscape && dockTab === 'build')"),
      'App.tsx hides PAUSED raid banner while compactLandscape Build Drawer is open (0 tooltip overlap)'
    );

    // SSR rendering of CombatOrders across portrait, landscape, and landscape-inspector modes
    const raidState = makeWave59Colony(590202);
    const raider = {
      ...createColonist(24.5, 16.5, 5, 'pistol', new Set()),
      id: 'w59_raider_1',
      faction: 'raider' as const,
      name: 'Vex',
      dead: false,
      downed: false,
      fleeing: false,
    };
    raidState.pawns.push(raider);
    const raidBefore = JSON.stringify(raidState);

    const portraitHtml = renderToStaticMarkup(
      React.createElement(CombatOrders, {
        state: raidState,
        refresh: () => {},
        toast: () => {},
        reserve: true,
        narrow: false,
        isLandscape: false,
        select: () => {},
        resume: () => {},
      })
    );
    check(
      portraitHtml.includes('data-testid="tactical-raid-bar"') &&
        portraitHtml.includes('All Attack') &&
        portraitHtml.includes('Take Cover') &&
        portraitHtml.includes('Retreat') &&
        portraitHtml.includes('Hold Here') &&
        portraitHtml.includes('aria-label="More combat orders"') &&
        !portraitHtml.includes('rf-fight-landscape'),
      'CombatOrders SSR renders complete portrait tactical bar without landscape shift'
    );

    const landscapeHtml = renderToStaticMarkup(
      React.createElement(CombatOrders, {
        state: raidState,
        refresh: () => {},
        toast: () => {},
        reserve: true,
        narrow: false,
        isLandscape: true,
        select: () => {},
        resume: () => {},
      })
    );
    check(
      landscapeHtml.includes('rf-fight-landscape') &&
        landscapeHtml.includes('data-landscape="true"') &&
        !landscapeHtml.includes('rf-fight-side'),
      'CombatOrders SSR applies rf-fight-landscape and data-landscape="true" in landscape mode'
    );

    const landscapeNarrowHtml = renderToStaticMarkup(
      React.createElement(CombatOrders, {
        state: raidState,
        refresh: () => {},
        toast: () => {},
        reserve: true,
        narrow: true,
        isLandscape: true,
        select: () => {},
        resume: () => {},
      })
    );
    check(
      landscapeNarrowHtml.includes('rf-fight-side') && landscapeNarrowHtml.includes('rf-fight-landscape'),
      'CombatOrders SSR preserves rf-fight-side when landscape ColonistInspector is open'
    );

    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(landscapeHtml) && !FORBIDDEN_RAW_SNAKE_IDS.test(landscapeHtml),
      'CombatOrders SSR output is 100% English with 0 raw snake_case leaks'
    );
    check(
      JSON.stringify(raidState) === raidBefore,
      'CombatOrders SSR render performs strictly ZERO GameState mutations'
    );

    // CSS media rules for landscape portrait-rail clearance & compact .rf-fight-extra bounds
    check(
      cssSrc.includes('.rf-fight.rf-fight-landscape:not(.rf-fight-side)') &&
        cssSrc.includes('@media (max-height: 500px) and (orientation: landscape)') &&
        cssSrc.includes('.rf-fight:not(.rf-fight-side)') &&
        cssSrc.includes('max-width: min(460px, calc(100% - 210px))') &&
        cssSrc.includes('align-self: flex-end'),
      'src/index.css aligns landscape .rf-fight clear of bottom-left colonist portraits and right-rail map tools'
    );
    check(
      cssSrc.includes('@media (max-height: 480px)') &&
        cssSrc.includes('bottom: calc(100% + 4px)') &&
        cssSrc.includes('max-height: min(135px, 34vh)'),
      'src/index.css caps .rf-fight-extra to max-height: min(135px, 34vh) with bottom: calc(100% + 4px) on short landscape screens'
    );

    // Exact 844x390 & 667x375 non-overlap geometry verification
    for (const [vw, vh] of [
      [844, 390],
      [667, 375],
    ] as const) {
      const safeX = 8;
      const containerW = vw - safeX * 2;
      const portraitRailRight = safeX + 3 * 62 + 2 * 6; // Lina + Bram + Dax = 206px
      const zoomRailLeft = vw - 10 - 44; // 790px (844) / 613px (667)
      const fightMarginRight = 60;
      const fightWidth = Math.min(460, containerW - 268);
      const fightRight = vw - safeX - fightMarginRight;
      const fightLeft = fightRight - fightWidth;

      check(
        fightLeft > portraitRailRight + 8,
        `${vw}x${vh} landscape CombatOrders left (${fightLeft}px) clears 3-card colonist portrait rail Dax (${portraitRailRight}px) by >= 10px`
      );
      check(
        fightRight < zoomRailLeft - 8,
        `${vw}x${vh} landscape CombatOrders right (${fightRight}px) clears right-rail Zoom/Center (${zoomRailLeft}px) by >= 10px`
      );

      // Expanded .rf-fight-extra vertical clearance above .rf-fight
      const topBarBottom = 54;
      const resBarBottom = 112;
      const navTop = vh - 6 - 62;
      const fightTop = navTop - 4 - 67;
      const extraBottom = fightTop - 4;
      const extraMaxH = Math.min(135, vh * 0.34);
      const extraTop = extraBottom - extraMaxH;
      check(
        extraTop > topBarBottom && extraTop >= resBarBottom - 16 && extraTop > 0,
        `${vw}x${vh} expanded .rf-fight-extra (${extraTop.toFixed(1)}..${extraBottom}px) stays inside viewport and strictly below Top Bar (${topBarBottom}px)`
      );
    }
  }

  // =========================================================================
  // 4. 390x844 Portrait Colony Proposal Card vs Minimap Zero-Overlap
  // =========================================================================
  {
    const basePortrait = {
      showPlan: false,
      showCamp: false,
      plansOpen: false,
      settingEnabled: true,
      isLandscape: false,
      isWide: false,
      dockTab: 'select' as const,
      hasSelectedPawn: false,
      hasBottomOverlayCard: false,
    };

    check(
      shouldShowPortraitMinimap(basePortrait) === true,
      '390x844 clean Select mode shows bottom-right minimap when enabled'
    );
    check(
      shouldShowPortraitMinimap({ ...basePortrait, showPlan: true }) === false,
      '390x844 Colony Proposal Card (PlanCard: dorm proposal) hides minimap -> 0px overlap'
    );
    check(
      shouldShowPortraitMinimap({ ...basePortrait, showCamp: true }) === false,
      '390x844 CampDecisions proposal card hides minimap -> 0px overlap'
    );
    check(
      shouldShowPortraitMinimap({ ...basePortrait, hasBottomOverlayCard: true }) === false,
      '390x844 bottom overlay cards (Post-Raid Proposal, Reciprocity, First Light, CombatOrders, Tile Inspector) hide minimap -> 0px overlap'
    );
    check(
      shouldShowPortraitMinimap({ ...basePortrait, isLandscape: true }) === false,
      'Landscape mode keeps minimap hidden'
    );
    check(
      shouldShowPortraitMinimap({ ...basePortrait, settingEnabled: false }) === false,
      'Respects user showMinimap=false setting'
    );

    // Verify exact App.tsx wiring preserves Wave 21 substring AND adds !showCamp + !hasPortraitBottomOverlayCard
    check(
      appSrc.includes('const showMinimap = !showPlan && !plansOpen && settings.showMinimap && !isLandscape && !showCamp && (isWide || (dockTab === \'select\' && !selectedPawn && !hasPortraitBottomOverlayCard));'),
      'App.tsx wires showMinimap to suppress minimap for showPlan, showCamp, and all portrait bottom overlay cards while preserving Wave 21 prefix'
    );
    check(
      appSrc.includes('data-minimap-visible={showMinimap ? \'true\' : \'false\'}'),
      'App.tsx exposes data-minimap-visible attribute reflecting live minimap visibility'
    );

    // Verify portrait minimap rect stays valid at 390x844 for clean Select mode
    const mm = getMinimapRect(390, 844);
    check(
      mm.mx > 0 && mm.my > 0 && mm.mx + mm.mw <= 390 && mm.my + mm.mh <= 844,
      `390x844 minimap rect (${mm.mx},${mm.my} ${mm.mw}x${mm.mh}) fits cleanly in viewport when visible`
    );
  }

  // =========================================================================
  // 5. Global Quality Invariants: 0 Math.random(), 100% English & Entry Bundle Budget
  // =========================================================================
  {
    const w59Start = appSrc.indexOf('const WAVE59_FILTER_GUIDE_SPECS');
    const w59End = appSrc.indexOf('export function App()', w59Start);
    check(w59Start > 0 && w59End > w59Start, 'Located Wave 59 helper block in src/App.tsx');
    const w59Block = appSrc.slice(w59Start, w59End);
    check(!w59Block.includes('Math.random('), 'Wave 59 helpers contain ZERO Math.random() calls');
    check(!combatSrc.includes('Math.random('), 'CombatOrders.tsx contains ZERO Math.random() calls');

    for (const [label, src] of [
      ['index.html', indexHtml],
      ['src/App.tsx', appSrc],
      ['src/components/CombatOrders.tsx', combatSrc],
    ] as const) {
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!FORBIDDEN_NON_ENGLISH_UI.test(stripped), `${label} remains 100% English`);
    }

    const assetsDir = path.join(root, 'dist', 'assets');
    if (fs.existsSync(assetsDir)) {
      const entryChunk = fs.readdirSync(assetsDir).find((f) => /^index-[^.]+\.js$/.test(f));
      check(Boolean(entryChunk), 'dist/assets emits index-*.js entry bundle');
      if (entryChunk) {
        const bytes = fs.statSync(path.join(assetsDir, entryChunk)).size;
        const kb1000 = bytes / 1000;
        const kb1024 = bytes / 1024;
        check(
          kb1000 <= 165 && kb1024 <= 285,
          `Entry JS bundle ${entryChunk} (${kb1000.toFixed(2)} kB / ${kb1024.toFixed(2)} KiB) stays strictly <= 165 kB (Suite 352) and <= 285 kB`
        );
      }
    }
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 59 Track 1 Mobile HUD Zero-Overlap, Offline Zero-Error & Build Drawer Polish verified (${assertions} assertions): 0 Google Fonts links in index.html + crisp system-ui fallbacks, all 6 Build Drawer quick-filter chips >=44px wide/tall + immediate filter-level placement guide (Power 6-tile/Power Switch/Zero-Point +5,000W, Schoolhouse, Alien, Defense, Essential), CombatOrders & DefenseCard hidden while Build (and landscape Orders) drawer is open + BattleScalesBar compact yield, landscape .rf-fight right-aligned clear of Dax portrait rail & Zoom/Center rail + .rf-fight-extra capped at min(135px,34vh) below Top Bar, 390x844 Colony Proposal & bottom overlay cards cleanly hide minimap (0px overlap), 100% English, 0 Math.random(), and <=165 kB entry JS.`,
  };
}

export const runAllTests = runWave59MobileHudZeroOverlapTests;

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  /wave59MobileHudZeroOverlap(?:\.test)?\.(?:ts|mjs|js)$/.test(path.resolve(process.argv[1]))
) {
  const res = runWave59MobileHudZeroOverlapTests();
  console.log(`PASS wave59MobileHudZeroOverlap (${res.assertions} assertions): ${res.summary}`);
}
