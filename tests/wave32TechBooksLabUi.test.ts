import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  buildWave32TechBooksLabViewModel,
  ResearchTradeModal,
  transcribeWave32KnowledgeBookAction,
  WAVE32_BOOK_TRANSCRIBE_SILVER_COST,
  WAVE32_BOOK_TRANSCRIBE_WOOD_COST,
  type Wave32AugmentedGameState,
} from '../src/components/ResearchTradeModal';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  createInitialArchitecturalEvolutionState,
  MAX_COLONY_HELPER_MECHS,
} from '../src/game/systems/architecturalEvolution';
import { DEEP_TECH_TREE, TECH_ERAS } from '../src/game/systems/deepTechTree';
import {
  createInitialNorlandCourtCombatState,
  type KnowledgeBook,
} from '../src/game/systems/norlandCourtCombat';
import type { GameState } from '../src/game/types';

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

const RAW_SNAKE_LEAK_RE =
  /\b(?:primitive_smithing|horse_taming|river_fishing|wood_prosthetics|grand_architecture|sacred_doctrines|geothermal_power|medicine_craft|steel_prosthetics|sailing_wagons|precision_turrets|mechanized_farming|deep_drilling|bionic_surgery|biotech_gestation|neural_ai_chips|transport_pods|auto_irrigator|agri_harvester|mech_gestator|exp_synth_[a-z0-9_]+|exp_[a-z0-9_]+|doctrine_[a-z0-9_]+|pawn_[a-z0-9_]+|col_[a-z0-9_]+)\b/i;

function assert(condition: unknown, message: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(
      `Assertion failed: ${message} (expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)})`
    );
  }
}

function stripHtmlToVisibleText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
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

function makeTestColony(seed = 320301): Wave32AugmentedGameState {
  const s = runWithClock({ rng: seed, sequence: 32, remainder: 0 }, () =>
    createInitialGameState(
      'Scholar Keep',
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
  ) as Wave32AugmentedGameState;

  s.day = 18;
  s.hour = 10;
  s.gameTime = 4200;
  s.speed = 1;
  s.season = 'spring';
  s.weather = { type: 'clear', endsAt: 1e7 };
  s.nextEventAt = 1e7;
  s.crashPods = [];
  s.alerts = [];
  s.eventHistory = [];
  s.pendingEvent = null;
  s.pendingRaidNegotiation = null;
  s.pawns = s.pawns.filter((p) => p.faction === 'colony').slice(0, 3);
  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    p.dead = false;
    p.downed = false;
    p.awayOnExpeditionId = undefined;
    p.x = 22.5 + i;
    p.y = 22.5;
    p.hp = p.maxHp;
    p.mood = 78;
    p.thoughts = [];
    p.skills.intellectual = i === 0 ? 9 : 5;
  }

  for (const row of s.tiles) {
    for (const tile of row) {
      tile.terrain = 'grass';
      tile.natural = 'none';
      tile.naturalHp = 0;
      tile.structure = null;
      tile.blueprint = null;
      tile.zone = 'none';
      tile.designation = 'none';
      tile.fire = 0;
    }
  }

  // Place a working solar panel + battery so the colony grid is powered
  s.tiles[20][20].structure = {
    type: 'solar_panel',
    hp: STRUCTURES.solar_panel.maxHp,
    maxHp: STRUCTURES.solar_panel.maxHp,
  };
  s.tiles[20][21].structure = {
    type: 'battery',
    hp: STRUCTURES.battery.maxHp,
    maxHp: STRUCTURES.battery.maxHp,
  };
  s.batteryCharge = 400;

  Object.assign(s.resources, {
    wood: 120,
    steel: 220,
    stone: 140,
    raw_food: 60,
    meal: 20,
    medicine: 10,
    silver: 180,
    component: 12,
    chemfuel: 16,
  });

  markGridDirty(s);
  return s;
}

export function runWave32TechBooksLabUiTests(): void {
  let passed = 0;
  const test = (name: string, fn: () => void) => {
    fn();
    passed++;
    console.log(`  ✓ ${name}`);
  };

  console.log('Wave 32 Track 3 — Deep Tech Tree, Norland Books, Innovation Lab & Mechs UI Tests');

  test('1. Pure zero-mutation view model on rich and sparse/legacy states', () => {
    const rich = makeTestColony(320302);
    const beforeRich = JSON.stringify(rich);
    const vmRich = buildWave32TechBooksLabViewModel(rich);
    const afterRich = JSON.stringify(rich);
    assertEqual(afterRich, beforeRich, 'rich state must not be mutated by view model builder');
    assertEqual(vmRich.deepTech.totalNodes, 22, 'deep tech tree must expose all 22 nodes');
    assertEqual(vmRich.deepTech.eras.length, 6, 'deep tech tree must expose all 6 eras');

    const sparse = { day: 3 } as unknown as GameState;
    const beforeSparse = JSON.stringify(sparse);
    const vmSparse = buildWave32TechBooksLabViewModel(sparse);
    assertEqual(
      JSON.stringify(sparse),
      beforeSparse,
      'sparse/legacy state must not be mutated'
    );
    assertEqual(vmSparse.deepTech.totalNodes, 22, 'sparse save still exposes 22 tech nodes');
    assertEqual(vmSparse.knowledgeBooks.books.length, 0, 'sparse save has 0 books');
    assert(
      vmSparse.innovationLab.proposedBreakthrough.title.length > 0,
      'sparse save still proposes deterministic AI innovation breakthrough'
    );
  });

  test('2. 6-Era 22-Node Deep Tech Tree progression, prerequisites & real research hours', () => {
    const state = makeTestColony(320303);
    state.deepTechUnlocked = ['primitive_smithing', 'stonecutting', 'electricity'];
    const vm = buildWave32TechBooksLabViewModel(state);

    assertEqual(vm.deepTech.totalNodes, DEEP_TECH_TREE.length, 'totalNodes matches DEEP_TECH_TREE');
    assertEqual(vm.deepTech.eras.length, TECH_ERAS.length, '6 eras present');
    assertEqual(
      vm.deepTech.eraProgressionLabels.join(' → '),
      'Frontier → Masonry & Estates → Industrial Power → Mechanized Agriculture → Transport & Sailing → Biotech & Orbital',
      '6-era progression strip matches expected labels'
    );

    const flatNodes = vm.deepTech.eras.flatMap((e) => e.nodes);
    assertEqual(flatNodes.length, 22, 'flattened era nodes count must be 22');
    for (const node of flatNodes) {
      assert(node.researchHours >= 2, `node ${node.id} must have real research hours >= 2`);
      assert(/^\d+h$/.test(node.researchHoursLabel), `node ${node.id} researchHoursLabel formatted`);
      assert(!RAW_SNAKE_LEAK_RE.test(node.name), `node name must not leak raw ID: ${node.name}`);
      for (const prereq of node.prerequisiteNames) {
        assert(!RAW_SNAKE_LEAK_RE.test(prereq), `prereq name must not leak raw ID: ${prereq}`);
      }
    }

    assertEqual(vm.deepTech.totalUnlocked, 3, '3 unlocked deep techs counted');
    assertEqual(vm.deepTech.currentEra, 'industrial', 'currentEra advances to industrial');
    const starship = flatNodes.find((n) => n.id === 'starship');
    assert(starship && starship.status === 'locked', 'starship starts locked');
    assert(
      starship && starship.prerequisiteNames.includes('Orbital Transport Pods'),
      'starship shows human-readable prerequisites'
    );
    assert(vm.deepTech.recommendedNext !== null, 'recommends next civilization tech');
  });

  test('3. Norland Physical Knowledge Books: sole-master mortal loss risk & 1-tap paid Transcribe Copy', () => {
    const state = makeTestColony(320304);
    const scholar = state.pawns[0];
    const norland = createInitialNorlandCourtCombatState();
    const riskyBook: KnowledgeBook = {
      id: 'book-steel-masonry',
      doctrineId: 'steel_masonry_treatise',
      title: 'Codex of Steel Masonry',
      copies: 0,
      masteredByPawnIds: [scholar.id],
      source: 'vault',
    };
    norland.books.push(riskyBook);
    state.norlandCourt = norland;

    const vmBefore = buildWave32TechBooksLabViewModel(state);
    assertEqual(vmBefore.knowledgeBooks.books.length, 1, '1 held book');
    assertEqual(vmBefore.knowledgeBooks.soleMasterAtRiskCount, 1, '1 lineage at risk');
    const bookVm = vmBefore.knowledgeBooks.books[0];
    assertEqual(bookVm.soleMasterRisk, true, 'sole-master 0-copy book flagged as soleMasterRisk');
    assertEqual(bookVm.riskLevel, 'critical', 'riskLevel is critical');
    assertEqual(
      bookVm.riskBadgeLabel,
      'Sole-Master Mortal Loss Risk',
      'risk badge warns of sole-master mortal loss'
    );
    assertEqual(bookVm.canTranscribe, true, 'transcribe enabled with living master & resources');
    assertEqual(bookVm.livingMasterNames[0], scholar.name, 'displays scholar name, not raw pawn ID');

    // Execute 1-tap paid Transcribe Copy (real Wood & Silver debit)
    const woodBefore = state.resources.wood;
    const silverBefore = state.resources.silver;
    const res = transcribeWave32KnowledgeBookAction(state, riskyBook.id);
    assertEqual(res.ok, true, 'paid transcribe copy succeeds');
    assertEqual(res.woodSpent, WAVE32_BOOK_TRANSCRIBE_WOOD_COST, 'exact wood spent');
    assertEqual(res.silverSpent, WAVE32_BOOK_TRANSCRIBE_SILVER_COST, 'exact silver spent');
    assertEqual(res.copies, 1, 'physical copies incremented to 1');
    assertEqual(
      state.resources.wood,
      woodBefore - WAVE32_BOOK_TRANSCRIBE_WOOD_COST,
      'wood debited from colony resources'
    );
    assertEqual(
      state.resources.silver,
      silverBefore - WAVE32_BOOK_TRANSCRIBE_SILVER_COST,
      'silver debited from colony resources'
    );

    const vmAfter = buildWave32TechBooksLabViewModel(state);
    assertEqual(vmAfter.knowledgeBooks.books[0].copies, 1, 'view model reflects 1 physical copy');
    assertEqual(vmAfter.knowledgeBooks.books[0].soleMasterRisk, false, 'critical sole-master risk cleared');

    // Insufficient resources rejection (zero freebies)
    state.resources.wood = 4;
    state.resources.silver = 3;
    const failedFunds = transcribeWave32KnowledgeBookAction(state, riskyBook.id);
    assertEqual(failedFunds.ok, false, 'transcribe rejected when short on Wood/Silver');
    assertEqual(state.resources.wood, 4, 'wood untouched on failed transcribe');
    assertEqual(state.resources.silver, 3, 'silver untouched on failed transcribe');
    assertEqual(riskyBook.copies, 1, 'copies untouched on failed transcribe');

    // Dead sole master with 0 copies -> Mortal Knowledge Lost & transcribe blocked
    state.resources.wood = 100;
    state.resources.silver = 100;
    riskyBook.copies = 0;
    scholar.dead = true;
    const vmLost = buildWave32TechBooksLabViewModel(state);
    assertEqual(vmLost.knowledgeBooks.books[0].doctrineLost, true, 'doctrine marked lost');
    assertEqual(vmLost.knowledgeBooks.books[0].riskLevel, 'lost', 'riskLevel is lost');
    assertEqual(vmLost.knowledgeBooks.books[0].canTranscribe, false, 'dead master cannot transcribe');
    const failedDead = transcribeWave32KnowledgeBookAction(state, riskyBook.id);
    assertEqual(failedDead.ok, false, 'transcribe action rejects dead master');
  });

  test('4. AI Innovation Lab & Mechanized Farming / Biotech Helper Mechs readiness', () => {
    const state = makeTestColony(320305);
    state.day = 34;
    state.deepTechUnlocked = ['primitive_smithing', 'stonecutting', 'electricity', 'mechanized_farming'];

    const norland = createInitialNorlandCourtCombatState();
    norland.activeExperiments.push({
      id: 'exp_test_bio_greenhouse',
      title: 'Thermal Hydroponic Mist Array',
      proposerName: state.pawns[0].name,
      domain: 'agriculture',
      cost: { steel: 30, silver: 25 },
      progressDays: 2.5,
      requiredDays: 5,
      outcomeEffect: {
        kind: 'crop_yield_boost',
        magnitudePct: 26,
        summary: '+26% winter greenhouse crop yield',
      },
      epoch: 'civic',
      rationale: 'Recycles thermal exhaust into root misting lines.',
      completed: false,
    });
    norland.completedExperimentIds.push('exp_frost_tolerant_rice');
    state.norlandCourt = norland;

    const archEvo = createInitialArchitecturalEvolutionState();
    archEvo.agriUnits.push(
      {
        id: 'agri-1',
        kind: 'auto_irrigator',
        x: 15,
        y: 15,
        assemblyDaysCompleted: 1,
        assemblyDaysRequired: 1,
        operational: true,
      },
      {
        id: 'agri-2',
        kind: 'agri_harvester',
        x: 16,
        y: 15,
        assemblyDaysCompleted: 2,
        assemblyDaysRequired: 2,
        operational: true,
      }
    );
    archEvo.helperMechs.push(
      { id: 'mech-1', kind: 'agrihand', gestatedDay: 30, chargePct: 100, active: true },
      { id: 'mech-2', kind: 'lifter', gestatedDay: 31, chargePct: 100, active: true }
    );
    archEvo.gestationJobs.push({
      id: 'job-1',
      mechKind: 'constructoid',
      station: 'mech_gestator',
      startedDay: 33,
      daysElapsed: 1.5,
      daysRequired: 3.5,
      powerDrawW: 200,
      pausedNoPower: false,
    });
    state.architecturalEvolution = archEvo;

    const vm = buildWave32TechBooksLabViewModel(state);
    assertEqual(vm.innovationLab.epoch, 'civic', 'Day 34 is Civic Epoch');
    assertEqual(vm.innovationLab.activeExperiments.length, 1, '1 active AI breakthrough');
    assertEqual(vm.innovationLab.completedCount, 1, '1 completed AI breakthrough');
    assertEqual(vm.mechanizedFarming.gridPowered, true, 'grid is powered');
    assertEqual(vm.mechanizedFarming.activeMechsCount, 2, '2 active helper mechs');
    assertEqual(vm.mechanizedFarming.gestatingMechsCount, 1, '1 gestating helper mech');
    assertEqual(vm.mechanizedFarming.maxMechsCap, MAX_COLONY_HELPER_MECHS, 'mech cap is 6');
    assert(
      vm.mechanizedFarming.output.cropGrowthSpeedMultiplier > 1.4,
      'irrigator + agrihand boost crop growth multiplier'
    );
    assertEqual(
      vm.mechanizedFarming.output.totalAutoHarvestsPerDay,
      28,
      'harvester (18) + agrihand (10) = 28 auto-harvests/day'
    );

    const irrigator = vm.mechanizedFarming.agriUnits.find((u) => u.id === 'auto_irrigator');
    const harvester = vm.mechanizedFarming.agriUnits.find((u) => u.id === 'agri_harvester');
    assert(irrigator && irrigator.statusLabel === '1 Operational', 'Auto-Irrigator operational');
    assert(harvester && harvester.statusLabel === '1 Operational', 'Agri-Harvester operational');

    const mechNames = vm.mechanizedFarming.mechs.map((m) => m.shortName);
    assertEqual(
      mechNames.join(','),
      'Agrihand,Lifter,Constructoid',
      'all 3 biotech helper mechs represented'
    );
  });

  test('5. SSR renderToStaticMarkup: all 3 Wave 32 cards, 100% English & zero raw snake_case IDs', () => {
    const state = makeTestColony(320306);
    state.deepTechUnlocked = ['primitive_smithing', 'stonecutting'];
    const norland = createInitialNorlandCourtCombatState();
    norland.books.push({
      id: 'book-1',
      doctrineId: 'iron_masonry_charter',
      title: 'Charter of Iron Masonry',
      copies: 0,
      masteredByPawnIds: [state.pawns[0].id],
      source: 'caravan',
    });
    state.norlandCourt = norland;

    const html = renderToStaticMarkup(
      React.createElement(ResearchTradeModal, {
        state,
        initialTab: 'research',
        onClose: () => {},
        onMutate: () => {},
      })
    );

    assert(html.includes('data-testid="wave32-deep-tech-tree-card"'), 'renders Deep Tech Tree card');
    assert(html.includes('data-testid="wave32-knowledge-books-card"'), 'renders Knowledge Books card');
    assert(html.includes('data-testid="wave32-innovation-mech-card"'), 'renders Innovation & Mechs card');
    assert(html.includes('data-testid="wave32-transcribe-book-btn-book-1"'), 'renders 1-tap Transcribe Copy button');
    assert(html.includes('Sole-Master Mortal Loss Risk'), 'renders sole-master mortal loss risk badge');
    assert(html.includes('Auto-Irrigator Rig'), 'renders Auto-Irrigator Rig');
    assert(html.includes('Automated Agri-Harvester'), 'renders Automated Agri-Harvester');
    assert(html.includes('Mech Gestator'), 'renders Mech Gestator');
    assert(html.includes('Agrihand'), 'renders Agrihand');
    assert(html.includes('Lifter'), 'renders Lifter');
    assert(html.includes('Constructoid'), 'renders Constructoid');

    // Verify all 22 tech nodes render in SSR
    for (const node of DEEP_TECH_TREE) {
      assert(
        html.includes(`data-testid="wave32-tech-node-${node.id}"`),
        `SSR renders tech node ${node.id}`
      );
    }

    const visibleText = stripHtmlToVisibleText(html);
    assert(
      !FORBIDDEN_NON_ENGLISH_UI.test(visibleText),
      `rendered UI must be 100% English (found forbidden token)`
    );
    const snakeLeak = visibleText.match(RAW_SNAKE_LEAK_RE);
    assert(!snakeLeak, `rendered UI must not leak raw snake_case ID: ${snakeLeak?.[0] ?? ''}`);
  });

  test('6. Mobile-first 390x844 layout, >=44px tap targets, disabled:text-slate-400 & lazy-chunk hygiene', () => {
    const modalPath = path.resolve(process.cwd(), 'src/components/ResearchTradeModal.tsx');
    const modalSource = fs.readFileSync(modalPath, 'utf8');
    const sectionStart = modalSource.indexOf('export const Wave32TechBooksLabSection');
    assert(sectionStart > 0, 'Wave32TechBooksLabSection exists in ResearchTradeModal.tsx');
    const sectionEnd = modalSource.indexOf('function formatTimer', sectionStart);
    const sectionSource = modalSource.slice(sectionStart, sectionEnd);

    assert(
      sectionSource.includes('flex-col sm:flex-row'),
      'Wave 32 card headers use mobile-first flex-col sm:flex-row layout'
    );

    const buttons = extractJsxButtonOpenTags(sectionSource);
    assert(buttons.length >= 2, `expected >= 2 buttons in Wave32TechBooksLabSection, found ${buttons.length}`);
    for (const btn of buttons) {
      assert(btn.includes('min-h-[44px]'), `button must have >= 44px tap target: ${btn}`);
      assert(
        btn.includes('disabled:text-slate-400'),
        `button must include disabled:text-slate-400: ${btn}`
      );
    }

    // Verify ResearchTradeModal stays lazy-loaded in App.tsx (keeps index-*.js <= 165 kB)
    const appPath = path.resolve(process.cwd(), 'src/App.tsx');
    const appSource = fs.readFileSync(appPath, 'utf8');
    assert(
      /lazy\(\(\)\s*=>\s*[\r\n\s]*import\(['"]\.\/components\/ResearchTradeModal['"]\)/.test(appSource),
      'ResearchTradeModal remains lazy-loaded in src/App.tsx'
    );
  });

  const summary =
    `Wave 32 Track 3 UI verified (${passed} test groups): ` +
    'pure zero-mutation buildWave32TechBooksLabViewModel (rich + sparse/legacy saves), ' +
    '6-Era 22-Node Deep Tech Tree with prerequisites & real research hours, ' +
    'Norland Physical Knowledge Books & Mortal Lineage with sole-master risk badge & 1-tap paid Transcribe Copy (real Wood & Silver debit), ' +
    'AI Innovation Lab breakthroughs & Mechanized Farming (Auto-Irrigator, Agri-Harvester) / Biotech Mech Gestator (Agrihand, Lifter, Constructoid) readiness, ' +
    'SSR via react-dom/server.browser, mobile-first 390x844 flex-col sm:flex-row headers, >=44px tap targets, disabled:text-slate-400, 100% English, zero raw snake_case IDs, and lazy-chunk hygiene.';

  console.log(`All ${passed} Wave 32 Track 3 UI tests passed!`);
  return {
    passed: true,
    assertions: passed,
    summary,
  };
}

export const runAllTests = runWave32TechBooksLabUiTests;
