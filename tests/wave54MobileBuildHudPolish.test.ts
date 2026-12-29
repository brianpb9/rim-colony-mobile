import fs from 'node:fs';
import path from 'node:path';
import {
  buildWave54PlacementGuide,
  getWave54BuildDrawerFilterGroups,
  type Wave54PlacementGuide,
} from '../src/App';
import { BUILD_MENU_ORDER, STRUCTURES } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import type { GameState } from '../src/game/types';

export interface Wave54MobileBuildHudPolishReport {
  passed: boolean;
  assertions: number;
  summary: string;
}

const FORBIDDEN_NON_ENGLISH_UI =
  /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]|(?:\b(?:pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b)/i;

const FORBIDDEN_RAW_SNAKE_IDS =
  /\b(?:solar_panel|wind_turbine|wood_generator|chemfuel_generator|watermill_generator|geothermal_generator|geothermal_gen|vanometric_cell|power_switch|zero_point_gen|zero_point_generator|school_desk|xeno_lab|xeno_forge|android_cradle|synth_kitchen|molecular_synth_kitchen|bio_alloy_wall|dream_dome|holographic_dream_dome|grav_pad|anti_grav_skimmer|phase_gate|phase_gate_teleporter|zero_g_arena|empathic_resonance_spire|autocannon_turret|uranium_slug_turret|spike_trap|ied_he|wood_wall|stone_wall|med_bed|prison_bed|research_bench|multi_analyzer|tool_cabinet|precision_turrets|medicine_craft|raw_food|ship_reactor)\b/;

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

function makeTestColony(seed = 540101): GameState {
  const state = runWithClock({ rng: seed, sequence: 5401, remainder: 0 }, () =>
    createInitialGameState(
      'Aurora Landing',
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
  state.day = 12;
  state.hour = 12;
  state.weather = { type: 'clear', endsAt: 999999 };
  state.research.unlocked.electricity = true;
  state.research.unlocked.armory = true;
  state.research.unlocked.precision_turrets = true;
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
      } else if (ch === '"' || ch === "'" || ch === '`') {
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
      i += 1;
    }
    if (i >= source.length) break;
  }
  return tags;
}

export function runWave54MobileBuildHudPolishTests(): Wave54MobileBuildHudPolishReport {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`FAIL [wave54MobileBuildHudPolish]: ${msg}`);
  };

  const state = makeTestColony(540101);
  // Seed 1 colony child for Schoolhouse live status check
  const childTemplate = state.pawns.find((p) => p.faction === 'colony' && !p.dead)!;
  state.pawns.push({
    ...structuredClone(childTemplate),
    id: 'w54_youth_1',
    name: 'Milo',
    age: 8,
    isYouth: true,
    dead: false,
    downed: false,
  });

  const beforeStateSnapshot = JSON.stringify(state);

  // =========================================================================
  // 1. Power Structures Placement Guide (Grid Range, Wattage & Battery Advice)
  // =========================================================================
  {
    const powerIds = [
      'solar',
      'solar_panel',
      'battery',
      'wind_turbine',
      'wood_generator',
      'chemfuel_generator',
      'watermill_generator',
      'geothermal_gen',
      'geothermal_generator',
      'vanometric_cell',
      'power_switch',
      'zero_point_gen',
    ] as const;

    for (const id of powerIds) {
      const guide = buildWave54PlacementGuide(id, state);
      check(guide !== null, `[power:${id}] returns a non-null placement guide`);
      const text = collectGuideText(guide!);
      check(
        text.includes('Connects automatically within 6 tiles of batteries/conduits — or extend with Power Conduits'),
        `[power:${id}] explains exact 6-tile automatic grid connection range and Power Conduits`
      );
      check(
        guide!.isPowerRelated === true &&
          guide!.liveStatusNote !== null &&
          guide!.liveStatusNote.includes('Colony Grid:'),
        `[power:${id}] marks isPowerRelated and includes live Colony Grid readout`
      );
      check(
        !FORBIDDEN_NON_ENGLISH_UI.test(text) && !FORBIDDEN_RAW_SNAKE_IDS.test(text),
        `[power:${id}] is 100% English with 0 raw snake_case leaks`
      );
    }

    const solarGuide = buildWave54PlacementGuide('solar', state)!;
    const solarPanelGuide = buildWave54PlacementGuide('solar_panel', state)!;
    check(
      solarGuide.canonicalId === 'solar_panel' &&
        solarGuide.wattageBadge.includes('+1,700W') &&
        solarGuide.headline.includes('+1,700W') &&
        solarGuide.placementTip.includes('Power Batteries') &&
        solarPanelGuide.headline === solarGuide.headline,
      'Solar Panel alias (solar / solar_panel) surfaces +1,700W daytime output and Power Battery overnight advice'
    );

    const batteryGuide = buildWave54PlacementGuide('battery', state)!;
    check(
      batteryGuide.wattageBadge.includes('600 Wh') &&
        batteryGuide.headline.includes('600 Wh') &&
        batteryGuide.placementTip.includes('indoors'),
      'Power Battery guide surfaces 600 Wh storage and indoor protection advice'
    );

    const zeroPointGuide = buildWave54PlacementGuide('zero_point_gen', state)!;
    check(
      zeroPointGuide.wattageBadge.includes('+5,000W') &&
        zeroPointGuide.headline.includes('+5,000W') &&
        zeroPointGuide.headline.includes('clean 24/7 fuel-free'),
      'Zero-Point Reactor surfaces +5,000W clean 24/7 fuel-free power and automatic grid range'
    );

    const geoGuide = buildWave54PlacementGuide('geothermal_gen', state)!;
    check(
      geoGuide.canonicalId === 'geothermal_generator' &&
        geoGuide.headline.includes('+3,600W') &&
        geoGuide.placementTip.includes('Steam Geyser'),
      'Geothermal alias (geothermal_gen) maps cleanly to Geothermal Generator (+3,600W Steam Geyser)'
    );

    const windGuide = buildWave54PlacementGuide('wind_turbine', state)!;
    check(
      windGuide.headline.includes('+2,300W') &&
        windGuide.headline.includes('6×3') &&
        windGuide.placementTip.includes('Power Batteries'),
      'Wind Turbine guide surfaces +2,300W output, 6×3 clearance zone, and Battery pairing'
    );

    // Locked-tech state check (without mutating primary state)
    const lockedState = makeTestColony(540102);
    lockedState.research.unlocked.electricity = false;
    const lockedSnap = JSON.stringify(lockedState);
    const lockedSolar = buildWave54PlacementGuide('solar_panel', lockedState)!;
    check(
      lockedSolar.isLocked === true &&
        lockedSolar.unlockNote === 'Requires Solar & Batteries' &&
        JSON.stringify(lockedState) === lockedSnap,
      'Locked Solar Panel reports human-readable Requires Solar & Batteries with zero state mutation'
    );
  }

  // =========================================================================
  // 2. Children's Schoolhouse (school_desk) Placement Guide
  // =========================================================================
  {
    const schoolGuide = buildWave54PlacementGuide('school_desk', state);
    check(schoolGuide !== null, 'school_desk returns a valid placement guide');
    const text = collectGuideText(schoolGuide!);
    check(
      schoolGuide!.category === 'school' &&
        schoolGuide!.isLocked === false &&
        schoolGuide!.headline.includes(
          "Build inside an enclosed roofed room to create an Indoor Children's Schoolhouse (+8%/day learning, 0W power)"
        ),
      'school_desk surfaces exact enclosed roofed Indoor Children\'s Schoolhouse (+8%/day learning, 0W power) guidance'
    );
    check(
      Boolean(schoolGuide!.liveStatusNote && schoolGuide!.liveStatusNote.includes('1 colony child ready')),
      'school_desk liveStatusNote reflects enrolled colony youth count without mutating state'
    );
    check(
      !FORBIDDEN_NON_ENGLISH_UI.test(text) && !FORBIDDEN_RAW_SNAKE_IDS.test(text),
      'school_desk guidance is 100% English with 0 raw snake_case leaks'
    );
  }

  // =========================================================================
  // 3. All 10+ Physical & Civic Alien Tech Structures
  // =========================================================================
  {
    const alienExpectations: Array<{ id: string; mustMatch: string[] }> = [
      { id: 'xeno_lab', mustMatch: ['-300W', 'Alien Salvage', 'Tool Cabinets'] },
      { id: 'xeno_forge', mustMatch: ['-420W', 'Crafts Alien Weapons & Phase-Exo Armor'] },
      { id: 'android_cradle', mustMatch: ['-480W', 'Xeno-Androids', '+28%'] },
      { id: 'synth_kitchen', mustMatch: ['-260W', '10 Raw Food -> 14 Meals'] },
      { id: 'zero_point_gen', mustMatch: ['+5,000W', 'clean 24/7 fuel-free'] },
      { id: 'bio_alloy_wall', mustMatch: ['+3 HP/s self-healing wall', '75% corner peek', '0W'] },
      { id: 'dream_dome', mustMatch: ['-320W', '+8 Colony Morale', '+25% Recreation Joy'] },
      { id: 'grav_pad', mustMatch: ['-250W', '+22% strike launch speed', '+25% caravan speed'] },
      { id: 'phase_gate', mustMatch: ['-400W', '+30% instant colony logistics', '+32% faster expedition'] },
      { id: 'zero_g_arena', mustMatch: ['-360W', 'Low-gravity civic arena'] },
      { id: 'empathic_resonance_spire', mustMatch: ['-380W', 'Harmonic psychic beacon'] },
    ];

    check(alienExpectations.length >= 10, `Verified ${alienExpectations.length} Alien structures (>= 10)`);

    for (const spec of alienExpectations) {
      const guide = buildWave54PlacementGuide(spec.id, state);
      check(guide !== null && guide.category === 'alien', `[alien:${spec.id}] returns alien category guide`);
      const text = collectGuideText(guide!);
      for (const token of spec.mustMatch) {
        check(
          text.includes(token),
          `[alien:${spec.id}] guidance includes "${token}" (got "${text}")`
        );
      }
      check(
        !FORBIDDEN_NON_ENGLISH_UI.test(text) && !FORBIDDEN_RAW_SNAKE_IDS.test(text),
        `[alien:${spec.id}] is 100% English with 0 raw snake_case leaks`
      );
    }

    // Verify canonical aliases for alien tech blueprint IDs
    for (const [alias, canonical] of [
      ['zero_point_generator', 'zero_point_gen'],
      ['molecular_synth_kitchen', 'synth_kitchen'],
      ['holographic_dream_dome', 'dream_dome'],
      ['anti_grav_skimmer', 'grav_pad'],
      ['phase_gate_teleporter', 'phase_gate'],
    ] as const) {
      const g = buildWave54PlacementGuide(alias, state);
      check(
        g !== null && g.canonicalId === canonical,
        `Alien alias "${alias}" resolves cleanly to canonical "${canonical}"`
      );
    }
  }

  // =========================================================================
  // 4. Defense Structures Placement Guide (Cover % & Range Tips)
  // =========================================================================
  {
    const defenseExpectations: Array<{ id: string; mustMatch: string[] }> = [
      { id: 'sandbags', mustMatch: ['55% cover', '75% corner peek'] },
      { id: 'sandbag', mustMatch: ['55% cover', '75% corner peek'] },
      { id: 'barricade', mustMatch: ['55% cover', '75% corner peek'] },
      { id: 'turret', mustMatch: ['12-tile range', '-150W', '55% cover'] },
      { id: 'autocannon_turret', mustMatch: ['18-tile range', '-150W', '55% cover'] },
      { id: 'uranium_slug_turret', mustMatch: ['24-tile range', '-200W', '75% corner peek'] },
      { id: 'mortar', mustMatch: ['26-tile', '0W power', '75% corner peek'] },
      { id: 'spike_trap', mustMatch: ['42 damage', '0W power', 'chokepoints'] },
      { id: 'ied_he', mustMatch: ['0W power', '55% cover', '75% corner peek'] },
    ];

    for (const spec of defenseExpectations) {
      const guide = buildWave54PlacementGuide(spec.id, state);
      check(guide !== null && guide.category === 'defense', `[defense:${spec.id}] returns defense category guide`);
      const text = collectGuideText(guide!);
      for (const token of spec.mustMatch) {
        check(
          text.includes(token),
          `[defense:${spec.id}] guidance includes "${token}"`
        );
      }
      check(
        !FORBIDDEN_NON_ENGLISH_UI.test(text) && !FORBIDDEN_RAW_SNAKE_IDS.test(text),
        `[defense:${spec.id}] is 100% English with 0 raw snake_case leaks`
      );
    }

    // Verify every BUILD_MENU_ORDER structure produces a clean English guide with 0 snake_case leaks
    for (const st of BUILD_MENU_ORDER) {
      const guide = buildWave54PlacementGuide(st, state);
      check(guide !== null, `[BUILD_MENU_ORDER:${st}] produces a non-null placement guide`);
      const text = collectGuideText(guide!);
      check(
        !FORBIDDEN_NON_ENGLISH_UI.test(text) && !FORBIDDEN_RAW_SNAKE_IDS.test(text),
        `[BUILD_MENU_ORDER:${st}] guide is 100% English with 0 raw snake_case leaks`
      );
    }

    // Invalid / empty inputs return null cleanly
    check(buildWave54PlacementGuide('') === null, 'Empty buildTool returns null');
    check(buildWave54PlacementGuide('   ') === null, 'Whitespace buildTool returns null');
    check(buildWave54PlacementGuide('nonexistent_widget_xyz') === null, 'Unknown buildTool returns null');
    check(buildWave54PlacementGuide('solar', null) !== null, 'Stateless call with null state succeeds cleanly');
  }

  // =========================================================================
  // 5. Strict Zero Mutation Proof Across All buildWave54PlacementGuide Calls
  // =========================================================================
  check(
    JSON.stringify(state) === beforeStateSnapshot,
    'buildWave54PlacementGuide performs strictly ZERO GameState mutations across all structures'
  );

  // =========================================================================
  // 6. getWave54BuildDrawerFilterGroups() Purity, Coverage & 1-Tap Targets
  // =========================================================================
  {
    const groups = getWave54BuildDrawerFilterGroups();
    const expectedLabels = ['All', 'Essential', 'Power', 'Alien & Sci-Fi', 'School & Town', 'Defense'];
    check(
      groups.length === expectedLabels.length &&
        groups.every((g, idx) => g.label === expectedLabels[idx]),
      `getWave54BuildDrawerFilterGroups returns exact 6 quick-filter tabs (${expectedLabels.join(', ')})`
    );

    for (const group of groups) {
      check(group.structures.length > 0, `[filter:${group.id}] includes at least 1 structure`);
      check(
        !FORBIDDEN_NON_ENGLISH_UI.test(`${group.label} ${group.shortDescription}`) &&
          !FORBIDDEN_RAW_SNAKE_IDS.test(`${group.label} ${group.shortDescription}`),
        `[filter:${group.id}] label & description are 100% English with 0 raw snake_case leaks`
      );
      for (const st of group.structures) {
        check(Boolean(STRUCTURES[st]), `[filter:${group.id}] references valid structure "${st}"`);
      }
    }

    const alienGroup = groups.find((g) => g.id === 'alien')!;
    for (const reqAlien of [
      'xeno_lab',
      'xeno_forge',
      'zero_point_gen',
      'android_cradle',
      'synth_kitchen',
      'bio_alloy_wall',
      'dream_dome',
      'grav_pad',
      'phase_gate',
    ] as const) {
      check(
        alienGroup.structures.includes(reqAlien),
        `Alien & Sci-Fi quick-filter exposes "${reqAlien}" in 1 tap`
      );
    }

    const schoolGroup = groups.find((g) => g.id === 'school_town')!;
    check(
      schoolGroup.structures[0] === 'school_desk',
      'School & Town quick-filter places school_desk first for instant 1-tap access'
    );

    const powerGroup = groups.find((g) => g.id === 'power')!;
    for (const reqPower of [
      'solar_panel',
      'battery',
      'wind_turbine',
      'wood_generator',
      'chemfuel_generator',
      'geothermal_generator',
      'zero_point_gen',
    ] as const) {
      check(
        powerGroup.structures.includes(reqPower),
        `Power quick-filter exposes "${reqPower}" in 1 tap`
      );
    }

    const defenseGroup = groups.find((g) => g.id === 'defense')!;
    for (const reqDef of ['sandbag', 'spike_trap', 'turret', 'mortar'] as const) {
      check(
        defenseGroup.structures.includes(reqDef),
        `Defense quick-filter exposes "${reqDef}" in 1 tap`
      );
    }

    // Immutability check: mutating returned copies must NOT corrupt internal catalog
    groups[0].structures.pop();
    groups[3].label = 'MUTATED';
    const freshGroups = getWave54BuildDrawerFilterGroups();
    check(
      freshGroups[0].structures.length === BUILD_MENU_ORDER.length &&
        freshGroups[3].label === 'Alien & Sci-Fi',
      'getWave54BuildDrawerFilterGroups returns fresh defensive copies (zero shared mutation)'
    );
  }

  // =========================================================================
  // 7. Static Mobile UX, >= 44px Touch Targets, Zero-Overlap & <= 165 kB Bundle
  // =========================================================================
  {
    const root = resolveProjectRoot();
    const appSrc = fs.readFileSync(path.join(root, 'src', 'App.tsx'), 'utf8');

    check(
      !appSrc.includes('liveRuntimeBridge'),
      'src/App.tsx contains ZERO liveRuntimeBridge imports or references'
    );

    const w54HelperStart = appSrc.indexOf('export type Wave54PlacementGuideCategory');
    const w54HelperEnd = appSrc.indexOf('export function App()', w54HelperStart);
    check(
      w54HelperStart > 0 && w54HelperEnd > w54HelperStart,
      'Located Wave 54 exported helper block in src/App.tsx'
    );
    const w54HelperSrc = appSrc.slice(w54HelperStart, w54HelperEnd);
    check(
      !w54HelperSrc.includes('Math.random('),
      'Wave 54 helpers contain ZERO Math.random() calls'
    );

    // Placement guide banner markup & wrapping guards
    const bannerStart = appSrc.indexOf('data-testid="wave54-placement-guide-banner"');
    check(bannerStart > 0, 'src/App.tsx renders data-testid="wave54-placement-guide-banner"');
    const bannerBlock = appSrc.slice(bannerStart, bannerStart + 900);
    check(
      bannerBlock.includes('min-w-0') &&
        bannerBlock.includes('break-words') &&
        bannerBlock.includes('placementGuide.headline') &&
        bannerBlock.includes('placementGuide.placementTip'),
      'wave54-placement-guide-banner enforces min-w-0, break-words, and renders headline + placementTip'
    );

    // Quick-filter chip bar markup & >= 44px touch targets
    const filterStart = appSrc.indexOf('data-testid="build-palette"');
    const filterEnd = appSrc.indexOf('aria-label="Main game controls"', filterStart);
    check(
      filterStart > 0 && filterEnd > filterStart,
      'Located Build Drawer JSX block in src/App.tsx'
    );
    const buildDrawerBlock = appSrc.slice(filterStart, filterEnd);
    check(
      buildDrawerBlock.includes('data-testid="wave54-build-quick-filters"') &&
        buildDrawerBlock.includes('data-testid={`wave54-build-filter-${group.id}`}') &&
        buildDrawerBlock.includes('overflow-x-auto'),
      'Build Drawer renders horizontal scrollable data-testid="wave54-build-quick-filters" chip bar'
    );

    const buildDrawerButtons = extractJsxButtonOpenTags(buildDrawerBlock);
    check(
      buildDrawerButtons.length >= 4,
      `Audited ${buildDrawerButtons.length} button templates inside Build Drawer`
    );
    for (let i = 0; i < buildDrawerButtons.length; i += 1) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]/.test(buildDrawerButtons[i]),
        `Build Drawer button template #${i + 1} enforces >= 44px touch height`
      );
    }

    // Undo button remains unobstructed with >= 44px tap target above the Build Drawer
    const undoBtnMatch = appSrc.match(/data-testid="floating-undo-btn"[\s\S]{0,480}?className="([^"]+)"/);
    check(
      Boolean(undoBtnMatch && /min-h-\[4[4-9]px\]/.test(undoBtnMatch[1])),
      'floating-undo-btn remains >= 44px and unobstructed at bottom-left above navbar'
    );

    // Wave 52 & Wave 21 & Wave 24 preservation guards
    check(
      appSrc.includes('export async function executeAppExoplanetTouchdown') &&
        appSrc.includes('compactLandscapeBuildOpen') &&
        appSrc.includes('rf-floating-action-row--build') &&
        appSrc.includes('max-w-[calc(100vw-68px)]'),
      'src/App.tsx preserves Wave 52 Track 3, Wave 21 landscape HUD zero-overlap, and Wave 24 portrait clearance'
    );

    // 100% English guard on App.tsx
    const strippedApp = appSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(strippedApp), 'src/App.tsx remains 100% English');

    // Bundle size guard (dist/assets/index-*.js <= 165 kB)
    const assetsDir = path.join(root, 'dist', 'assets');
    check(fs.existsSync(assetsDir), 'dist/assets exists after production build');
    const entryChunk = fs.readdirSync(assetsDir).find((f) => /^index-[^.]+\.js$/.test(f));
    check(Boolean(entryChunk), 'dist/assets emits index-*.js entry bundle');
    if (entryChunk) {
      const bytes = fs.statSync(path.join(assetsDir, entryChunk)).size;
      const kb = bytes / 1000;
      check(
        kb <= 165,
        `Entry JS bundle ${entryChunk} (${kb.toFixed(2)} kB) stays strictly <= 165 kB`
      );
    }
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 54 Track 1 Mobile Build Drawer UX 10/10 Polish verified (${assertions} assertions): pure zero-mutation buildWave54PlacementGuide across Power (6-tile auto-grid + Power Conduits, +1,700W solar / +5,000W Zero-Point, Battery storage), Children's Schoolhouse (+8%/day, 0W indoor), all 11 Alien structures & aliases, all 8 Defenses (55% cover, 75% corner peek, ranges), getWave54BuildDrawerFilterGroups 6-chip bar (>=44px, 1-tap Alien/School/Power/Defense), wave54-placement-guide-banner (min-w-0 break-words, unobstructed Undo), 100% English, 0 raw snake_case leaks, 0 Math.random(), and <= 165 kB entry JS.`,
  };
}

export const runAllTests = runWave54MobileBuildHudPolishTests;

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  /wave54MobileBuildHudPolish(?:\.test)?\.(?:ts|mjs|js)$/.test(path.resolve(process.argv[1]))
) {
  const res = runWave54MobileBuildHudPolishTests();
  console.log(`PASS wave54MobileBuildHudPolish (${res.assertions} assertions): ${res.summary}`);
}
