import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  WatchBar,
  buildWave40CivPulseViewModel,
  buildWatchBarViewModel,
} from '../src/components/WatchBar';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { markGridDirty } from '../src/game/colonyIndex';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import type { GameState } from '../src/game/types';

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

const RAW_SNAKE_LEAK_RE =
  /\b(?:frontier_timber|stone_masonry|steel_citadel|recon_armor|marine_armor|cataphract_armor|power_armor|gravship_propulsion|chemfuel_tank|crew_cabins|biotech_gestation|wood_wall|stone_wall|raw_food|leader_ai|crew_ai)\b/;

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

function makeTestColony(seed = 400401): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Dawnridge',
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
  state.day = 28;
  state.hour = 14.0;
  state.gameTime = 2100;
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
  if (state.pawns[0]) {
    state.pawns[0].name = 'Elena Vance';
    state.pawns[0].isMayor = true;
    state.mayorId = state.pawns[0].id;
  }
  if (state.pawns[1]) state.pawns[1].name = 'Marcus Cole';
  if (state.pawns[2]) state.pawns[2].name = 'Sora Lin';
  markGridDirty(state);
  return state;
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
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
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

export function runWave40WatchBarPolishTests(): {
  passed: boolean;
  assertions: number;
  summary: string;
} {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) {
      throw new Error(`wave40WatchBarPolish failed: ${msg}`);
    }
  };

  // =========================================================================
  // 1. Legacy Save Fallback, Zero Mutation, Deep-Freeze & Determinism
  // =========================================================================
  {
    const legacyState = makeTestColony(400401);
    delete (legacyState as unknown as Record<string, unknown>).livingExpansion;
    const beforeJson = JSON.stringify(legacyState);
    const frozenLegacy = deepFreeze(structuredClone(legacyState));

    const vm1 = buildWave40CivPulseViewModel(legacyState);
    const vm2 = buildWave40CivPulseViewModel(frozenLegacy);
    const afterJson = JSON.stringify(legacyState);

    check(beforeJson === afterJson, 'buildWave40CivPulseViewModel causes zero mutation on legacy save');
    check(
      !Object.prototype.hasOwnProperty.call(legacyState, 'livingExpansion'),
      'buildWave40CivPulseViewModel never lazily attaches livingExpansion'
    );
    check(JSON.stringify(vm1) === JSON.stringify(vm2), 'buildWave40CivPulseViewModel is 100% deterministic');
    check(vm1.eraTier === 1 && vm1.eraLabel === 'Frontier Timber', 'legacy save defaults to Frontier Timber era');
    check(
      vm1.federationMembersCount === 0 && vm1.federationLabel === 'Independent',
      'legacy save defaults to Independent federation status'
    );
    check(
      vm1.powerArmorCount === 0 && vm1.helperMechsCount === 0 && vm1.forcesLabel === '0 Armor · 0 Mechs',
      'legacy save defaults to 0 Armor · 0 Mechs'
    );
    check(
      vm1.monolithLevel === 0 && vm1.monolithLabel === 'Dormant' && !vm1.gravshipReady && vm1.gravshipLabel === 'Not Built',
      'legacy save defaults to Dormant monolith and Not Built gravship'
    );
    check(!JSON.stringify(vm1).includes('NaN'), 'legacy Civ Pulse view-model contains zero NaN values');
    check(!RAW_SNAKE_LEAK_RE.test(vm1.summaryLine), 'legacy summaryLine has zero raw snake_case');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(vm1.summaryLine), 'legacy summaryLine is 100% English');
  }

  // =========================================================================
  // 2. Full livingExpansion State (Era, Federation, Power Armor, Mechs, Monolith & Gravship)
  // =========================================================================
  {
    const fullState = makeTestColony(400402);
    const aug = fullState as unknown as Record<string, unknown>;
    aug.livingExpansion = {
      version: 1,
      lastExpansionDay: 28,
      architecturalEvolution: {
        version: 1,
        currentTier: 3,
        epochId: 'steel_citadel',
        helperMechs: [
          { id: 'mech-1', kind: 'lifter', active: true },
          { id: 'mech-2', kind: 'constructoid', active: true },
        ],
      },
      federation: {
        charter: { name: 'Northern Rim League' },
        members: [
          { id: 'home', name: 'Dawnridge', status: 'active' },
          { id: 'outpost-a', name: 'Ironspire', status: 'active' },
          { id: 'outpost-b', name: 'Frostwatch', status: 'active' },
          { id: 'outpost-c', name: 'Ashfall', status: 'seceded' },
        ],
      },
      rimworldArmory: {
        stockpile: [
          { uid: 'eq-1', id: 'recon_armor', kind: 'armor' },
          { uid: 'eq-2', id: 'flak_vest', kind: 'armor' },
          { uid: 'eq-3', id: 'cataphract_armor', kind: 'armor' },
        ],
        colonistLoadouts: {
          [fullState.pawns[0].id]: {
            armor: [
              { uid: 'eq-4', id: 'marine_armor', kind: 'armor' },
              { uid: 'eq-5', id: 'marine_helmet', kind: 'armor' },
            ],
          },
        },
      },
      norlandCourt: {
        helperMechs: [
          { id: 'mech-2', kind: 'constructoid', active: true }, // duplicate id, must deduplicate
          { id: 'mech-3', kind: 'agrihand', active: true },
          { id: 'mech-4', kind: 'cleansweeper', active: false }, // inactive, must ignore
        ],
      },
      anomalyOdyssey: {
        monolith: { level: 2 },
        gravship: {
          modules: {
            gravcore: 1,
            thrusters: 2,
            chemfuel_tank: 1,
            crew_cabins: 1,
          },
          hull: 180,
          maxHull: 200,
          cooldownUntilDay: 20,
          activeExpedition: null,
        },
      },
    };

    const frozenFull = deepFreeze(structuredClone(fullState));
    const vm = buildWave40CivPulseViewModel(frozenFull);

    check(vm.eraTier === 3 && vm.eraLabel === 'Steel & Plasteel Citadel', `reads Tier 3 era (${vm.eraLabel})`);
    check(
      vm.federationMembersCount === 3 && vm.federationName === 'Northern Rim League' && vm.federationLabel === '3 Members',
      `counts 3 active federation members excluding seceded (${vm.federationLabel})`
    );
    check(vm.powerArmorCount === 3, `counts 3 Power Armor suits across stockpile & loadouts (${vm.powerArmorCount})`);
    check(vm.helperMechsCount === 3, `counts 3 unique active Helper Mechs deduplicated (${vm.helperMechsCount})`);
    check(vm.forcesLabel === '3 Armor · 3 Mechs', `formats forcesLabel cleanly (${vm.forcesLabel})`);
    check(vm.monolithLevel === 2 && vm.monolithLabel === 'Tier 2 Resonant', `reads Monolith Tier 2 (${vm.monolithLabel})`);
    check(
      vm.gravshipModulesInstalled === 4 && vm.gravshipReady === true && vm.gravshipLabel === 'Launch Ready',
      `reads Launch Ready Gravship (${vm.gravshipLabel})`
    );
    check(!RAW_SNAKE_LEAK_RE.test(vm.summaryLine), 'full Civ Pulse summaryLine has zero raw snake_case');
  }

  // =========================================================================
  // 3. Compact Serialized Save Formats (Federation, Armory, Court, Anomaly/Odyssey)
  // =========================================================================
  {
    const compactState = makeTestColony(400403);
    const aug = compactState as unknown as Record<string, unknown>;
    aug.deepTechUnlocked = ['stonecutting', 'electricity', 'gravship_propulsion'];
    aug.rimworldArmory = {
      v: 1,
      n: 5,
      // 14 = recon_armor, 16 = marine_armor, 18 = cataphract_armor, 11 = flak_vest (ignored)
      s: [
        ['u1', 14, 3],
        ['u2', 11, 2],
      ],
      l: [['p1', null, [['u3', 18, 5]], null, 0, 0]],
      o: [],
    };
    aug.livingExpansion = {
      version: 1,
      lastExpansionDay: 28,
      federation: {
        v: 1,
        sd: 1,
        d: 28,
        sq: 4,
        ch: ['Frontier Compact', 12, 3, 10, 82],
        m: [
          ['home', 'Dawnridge'],
          ['echo-1', 'Suncreek'],
        ],
        cv: [],
        rc: [],
        rd: [],
        vt: [],
        sc: [],
        cr: [],
      },
      norlandCourt: {
        v: 1,
        d: 28,
        sd: 1,
        m: [],
        n: [],
        b: [],
        hm: [
          { i: 'hm-1', k: 'lifter', g: 20, c: 95 },
          { i: 'hm-2', k: 'agrihand', g: 22, c: 90, a: 0 },
        ],
        st: [0, 0, 0, 0, 0, 0],
      },
      anomalyOdyssey: {
        v: 1,
        s: 1,
        r: 2,
        d: 28,
        u: 3,
        m: [3, 14, 120, 300, 40, 8, 0, []],
        b: 1,
        c: [],
        g: {
          md: [1, 1, 1, 1],
          h: 200,
          mh: 200,
          f: 180,
          cd: 0,
          hc: 2,
          ax: ['exp-1', 'sky_dock_derelict', 27, 30, 60, 12, 4, []],
        },
        l: [],
        inc: [],
      },
    };

    const vm = buildWave40CivPulseViewModel(deepFreeze(structuredClone(compactState)));
    check(vm.eraTier === 4 && vm.eraLabel === 'Biotech & Orbital', `compact save reads Biotech & Orbital era (${vm.eraLabel})`);
    check(vm.federationMembersCount === 2 && vm.federationName === 'Frontier Compact', 'compact federation save parsed cleanly');
    check(vm.powerArmorCount === 2, `compact armory save counts 2 Power Armor suits (${vm.powerArmorCount})`);
    check(vm.helperMechsCount === 1 && vm.forcesLabel === '2 Armor · 1 Mech', 'compact norlandCourt counts 1 active Helper Mech');
    check(vm.monolithLevel === 3 && vm.monolithLabel === 'Tier 3 Ascendant', 'compact monolith Tier 3 parsed cleanly');
    check(vm.gravshipInFlight === true && vm.gravshipReady === false && vm.gravshipLabel === 'In Flight', 'compact active gravship expedition reports In Flight');
  }

  // =========================================================================
  // 4. Sparse / Minimal Save Resilience
  // =========================================================================
  {
    const sparse = {
      day: 1,
      hour: 8,
      gameTime: 0,
      pawns: [],
      tiles: [],
      resources: {},
      alerts: [],
    } as unknown as GameState;
    const before = JSON.stringify(sparse);
    const vm = buildWave40CivPulseViewModel(sparse);
    check(before === JSON.stringify(sparse), 'sparse save remains completely unmutated');
    check(!JSON.stringify(vm).includes('NaN'), 'sparse save produces zero NaN values');
  }

  // =========================================================================
  // 5. SSR Render Verification (react-dom/server.browser)
  // =========================================================================
  {
    const ssrState = makeTestColony(400405);
    activateAutopilot(ssrState);
    (ssrState as unknown as Record<string, unknown>).livingExpansion = {
      version: 1,
      lastExpansionDay: 28,
      architecturalEvolution: { version: 1, currentTier: 2, epochId: 'stone_masonry', helperMechs: [] },
      federation: {
        charter: { name: 'Vanguard Pact' },
        members: [
          { id: 'home', status: 'active' },
          { id: 'sister-1', status: 'active' },
        ],
      },
      rimworldArmory: {
        stockpile: [{ uid: 'pa-1', id: 'marine_armor', kind: 'armor' }],
        colonistLoadouts: {},
      },
      norlandCourt: {
        helperMechs: [{ id: 'hm-1', kind: 'lifter', active: true }],
      },
      anomalyOdyssey: {
        monolith: { level: 1 },
        gravship: {
          modules: { gravcore: 1, thrusters: 1, chemfuel_tank: 0, crew_cabins: 0 },
          hull: 100,
          maxHull: 100,
          cooldownUntilDay: 0,
          activeExpedition: null,
        },
      },
    };

    // 5a. Default closed WatchBar: zero clutter added to top/bottom HUD bar
    const closedHtml = renderToStaticMarkup(
      React.createElement(WatchBar, {
        state: ssrState,
        follow: 'director',
        onFollow: () => {},
        onExit: () => {},
        onOpenLiveDrama: () => {},
        onSpeed: () => {},
        onPlans: () => {},
        onBeginHandsFree: () => {},
        onTakeOver: () => {},
      })
    );
    check(closedHtml.includes('data-testid="watch-mode"'), 'WatchBar closed SSR renders watch-mode');
    check(closedHtml.includes('data-testid="watchbar-ai-mind-btn"'), 'WatchBar closed SSR preserves AI Mind trigger pill');
    check(!closedHtml.includes('data-testid="watchbar-ai-mind-sheet"'), 'WatchBar overlay sheet starts closed by default (Suite 237 invariant)');
    check(!closedHtml.includes('data-testid="watchbar-civ-pulse-strip"'), 'Civilization Pulse strip does not clutter closed top/bottom HUD bar');

    // 5b. Open WatchBar overlay sheet: renders compact Civilization Pulse strip cleanly
    const openHtml = renderToStaticMarkup(
      React.createElement(WatchBar, {
        state: ssrState,
        follow: 'director',
        onFollow: () => {},
        onExit: () => {},
        onOpenLiveDrama: () => {},
        onSpeed: () => {},
        onPlans: () => {},
        onBeginHandsFree: () => {},
        onTakeOver: () => {},
        initialAiMindOpen: true,
      })
    );
    check(openHtml.includes('data-testid="watchbar-ai-mind-sheet"'), 'WatchBar open SSR renders watchbar-ai-mind-sheet overlay');
    check(openHtml.includes('data-testid="watchbar-civ-pulse-strip"'), 'WatchBar open SSR renders watchbar-civ-pulse-strip');
    check(openHtml.includes('data-testid="watchbar-civ-pulse-era"'), 'Civilization Pulse renders Active Era tile');
    check(openHtml.includes('data-testid="watchbar-civ-pulse-federation"'), 'Civilization Pulse renders Federation tile');
    check(openHtml.includes('data-testid="watchbar-civ-pulse-forces"'), 'Civilization Pulse renders Armor & Mechs tile');
    check(openHtml.includes('data-testid="watchbar-civ-pulse-endgame"'), 'Civilization Pulse renders Monolith & Ship tile');
    check(openHtml.includes('Stone Masonry Estates'), 'Civilization Pulse displays active Era label');
    check(openHtml.includes('2 Members'), 'Civilization Pulse displays Federation member count');
    check(openHtml.includes('1 Armor · 1 Mech'), 'Civilization Pulse displays Power Armor & Helper Mechs count');
    check(openHtml.includes('Tier 1 Awakening · 2/4 Modules'), 'Civilization Pulse displays Monolith & Gravship status');

    const visibleText = stripHtmlTags(openHtml);
    check(!RAW_SNAKE_LEAK_RE.test(visibleText), 'WatchBar open SSR visible text contains zero raw snake_case IDs');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(visibleText), 'WatchBar open SSR visible text is 100% English');

    const watchVm = buildWatchBarViewModel(ssrState);
    check(watchVm.competingCalloutCount <= 1, 'WatchBar preserves single-spotlight invariant');
    stopAutopilot(ssrState);
  }

  // =========================================================================
  // 6. Static Mobile UX Contract Audit (390x844 Portrait & 844x390 Landscape)
  // =========================================================================
  {
    const root = resolveProjectRoot();
    const watchSrc = fs.readFileSync(path.join(root, 'src', 'components', 'WatchBar.tsx'), 'utf8');

    check(
      !/^\s*import\b.*liveRuntimeBridge/m.test(watchSrc) &&
        !/\bimport\s*\([^)]*liveRuntimeBridge/.test(watchSrc),
      'WatchBar.tsx has ZERO liveRuntimeBridge imports'
    );
    check(!/\bMath\.random\s*\(/.test(watchSrc), 'WatchBar.tsx has ZERO Math.random() calls');

    const pulseSectionMatch = watchSrc.match(/data-testid="watchbar-civ-pulse-strip"[\s\S]*?<\/section>/);
    check(Boolean(pulseSectionMatch), 'WatchBar.tsx renders watchbar-civ-pulse-strip section inside overlay');
    const pulseSection = pulseSectionMatch![0];

    check(
      pulseSection.includes('flex-col sm:flex-row') &&
        pulseSection.includes('grid-cols-2 sm:grid-cols-4') &&
        pulseSection.includes('min-w-0') &&
        pulseSection.includes('overflow-hidden'),
      'Civilization Pulse strip enforces flex-col sm:flex-row, responsive 2->4 grid, min-w-0, and overflow-hidden'
    );

    const stripButtons = extractJsxButtonOpenTags(pulseSection);
    check(stripButtons.length >= 2, `Civilization Pulse strip buttons audited (${stripButtons.length})`);
    for (let i = 0; i < stripButtons.length; i += 1) {
      const btn = stripButtons[i];
      check(/min-h-\[(?:4[4-9]|[5-9]\d)px\]/.test(btn), `Civilization Pulse button #${i + 1} enforces min-h-[44px]`);
      check(btn.includes('disabled:text-slate-400'), `Civilization Pulse button #${i + 1} enforces disabled:text-slate-400`);
    }

    // Ensure HUD pulse strip was not bloated with Civ Pulse
    const hudPulseMatch = watchSrc.match(/data-testid="watch-district-pulse"[\s\S]*?<\/div>/);
    check(
      Boolean(hudPulseMatch && !hudPulseMatch[0].includes('watchbar-civ-pulse-strip')),
      'Top/bottom HUD bar remains uncluttered (Civ Pulse lives only inside overlay sheet)'
    );

    // Ensure rw-follow remains first <label>
    const firstLabel = watchSrc.match(/<label[\s\S]*?<\/label>/);
    check(Boolean(firstLabel && firstLabel[0].includes('rw-follow')), 'WatchBar preserves rw-follow as first <label>');
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 40 WatchBar Mobile UX Polish verified (${assertions} assertions): pure zero-mutation buildWave40CivPulseViewModel(state) + compact Civilization Pulse strip inside WatchBar overlay sheet (flex-col sm:flex-row, min-h-[44px], disabled:text-slate-400, 100% English, 0 snake_case, 0 liveRuntimeBridge imports, Suite 237 intact).`,
  };
}

export const runAllTests = runWave40WatchBarPolishTests;

const isDirectCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectCli) {
  const res = runWave40WatchBarPolishTests();
  console.log(res.summary);
}
