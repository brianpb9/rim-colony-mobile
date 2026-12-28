import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  buildWave39CourtMechsViewModel,
  CivicDynastyTab,
  executeCourtCounterPlotAction,
  gestateBiotechHelperMechAction,
  renewStewardMandateAction,
  transcribeCourtBookAction,
  WAVE39_BOOK_TRANSCRIBE_SILVER_COST,
  WAVE39_BOOK_TRANSCRIBE_WOOD_COST,
  WAVE39_COUNTER_PLOT_SILVER_COST,
} from '../src/components/CivicDynastyTab';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  createInitialNorlandCourtCombatState,
  issueStewardMandate,
  type NorlandCourtCombatState,
} from '../src/game/systems/norlandCourtCombat';
import {
  MAX_COLONY_HELPER_MECHS,
  type ArchitecturalEvolutionState,
} from '../src/game/systems/architecturalEvolution';
import type { DeepTechId } from '../src/game/systems/deepTechTree';
import type { GameState } from '../src/game/types';

type Wave39TestState = GameState & {
  deepTechUnlocked?: DeepTechId[];
  livingExpansion?: {
    norlandCourt?: NorlandCourtCombatState;
    architecturalEvolution?: ArchitecturalEvolutionState;
  };
};

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

const RAW_SNAKE_LEAK_RE =
  /\b(?:rival_faction|vault_metallurgy|field_chirurgery|biotech_gestation|mechanized_farming|mortal_knowledge_lost|assassinate_ruler|abduct_heir|heist_treasury_books|w39_col)\b/i;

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

function makeWave39Colony(seed = 390101, colonistCount = 6): Wave39TestState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Norland Bastion',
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
  ) as Wave39TestState;

  state.day = 18;
  state.hour = 11;
  state.gameTime = 1800;
  state.crashPods = [];
  state.alerts = [];
  state.eventHistory = [];
  state.pendingEvent = null;
  state.pendingRaidNegotiation = null;
  state.pawns = state.pawns.filter((p) => p.faction === 'colony').slice(0, colonistCount);

  while (state.pawns.length < colonistCount) {
    const used = new Set(state.pawns.map((p) => p.name));
    state.pawns.push(createColonist(14 + state.pawns.length, 14, state.pawns.length, 'rifle', used));
  }

  const names = [
    'Alden Mercer',
    'Seraphina Vale',
    'Gideon Cross',
    'Rowan Kestrel',
    'Mira Solis',
    'Bram Lind',
  ];

  state.pawns.forEach((p, idx) => {
    p.id = `w39_col_${idx + 1}`;
    p.name = names[idx] ?? `Settler ${idx + 1}`;
    p.faction = 'colony';
    p.dead = false;
    p.downed = false;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.age = 26 + idx;
    p.isYouth = false;
    p.mood = 74;
  });

  state.mayorId = state.pawns[0].id;
  Object.assign(state.resources, {
    wood: 300,
    stone: 250,
    steel: 400,
    component: 30,
    silver: 220,
    raw_food: 45,
    meal: 30,
    medicine: 10,
  });

  return state;
}

function attachRichNorlandCourt(state: Wave39TestState): NorlandCourtCombatState {
  const court = createInitialNorlandCourtCombatState();
  court.lastSteppedDay = state.day;
  // One active mandate (expires Day 20) and one expired mandate (issued Day 12, expired Day 15)
  court.mandates = [
    issueStewardMandate(state.pawns[0].id, 6, state.day - 1),
    issueStewardMandate(state.pawns[1].id, 8, state.day - 6),
  ];
  court.nobles = [
    {
      nobleId: state.pawns[1].id,
      name: state.pawns[1].name,
      loyalty: 24,
      ambition: 78,
      jealousy: 52,
      companionLongingDays: 7,
      personalSilver: 95,
      isSchemer: true,
      hasPartner: false,
      coupPlotProgress: 58,
      bribeTarget: 'rival_faction',
      exposed: false,
    },
    {
      nobleId: state.pawns[0].id,
      name: state.pawns[0].name,
      loyalty: 82,
      ambition: 42,
      jealousy: 10,
      companionLongingDays: 0,
      personalSilver: 50,
      isSchemer: false,
      hasPartner: true,
      coupPlotProgress: 0,
      exposed: false,
    },
  ];
  court.books = [
    {
      id: 'book-vault-metal',
      doctrineId: 'vault_metallurgy',
      title: 'Codex of Vault Metallurgy',
      copies: 0,
      masteredByPawnIds: [state.pawns[2].id],
      source: 'vault',
    },
    {
      id: 'book-field-surg',
      doctrineId: 'field_chirurgery',
      title: 'Manual of Field Chirurgery',
      copies: 2,
      masteredByPawnIds: [state.pawns[0].id, state.pawns[2].id],
      source: 'caravan',
    },
  ];
  state.livingExpansion = {
    ...(state.livingExpansion ?? {}),
    norlandCourt: court,
  };
  return court;
}

export function runWave39CourtMechsUiTests(): {
  passed: number;
  failed: number;
  total: number;
  summary: string;
} {
  let passed = 0;
  let failed = 0;
  const failures: string[] = [];

  const check = (cond: boolean, label: string) => {
    if (cond) {
      passed++;
    } else {
      failed++;
      failures.push(label);
      console.error(`  [FAIL] ${label}`);
    }
  };

  // -------------------------------------------------------------------------
  // 1. Pure Zero-Mutation ViewModel Verification
  // -------------------------------------------------------------------------
  {
    const fresh = makeWave39Colony(390101, 6);
    const snapBefore = JSON.stringify(fresh);
    const vm = buildWave39CourtMechsViewModel(fresh);
    const snapAfter = JSON.stringify(fresh);

    check(snapBefore === snapAfter, 'buildWave39CourtMechsViewModel performs ZERO mutation on fresh GameState');
    check(vm.court.mandates.length === 0 && vm.court.canIssueFirstMandate, 'Fresh colony can issue its first 3-day steward mandate');
    check(vm.mechBay.mechs.length === 3, 'Biotech Helper Mech Bay exposes all 3 helper mechs');
    check(
      vm.mechBay.mechs.map((m) => m.shortName).join(',') === 'Agrihand,Lifter,Constructoid',
      'Helper mechs are Agrihand, Lifter, and Constructoid'
    );
    check(!vm.mechBay.techUnlocked && vm.mechBay.mechs.every((m) => !m.canGestate), 'Helper mechs are locked until Biotech Gestation & Mechs is unlocked');

    // Sparse / minimal state resilience
    const sparse = { day: 1, resources: {}, pawns: [] } as unknown as GameState;
    const sparseBefore = JSON.stringify(sparse);
    const sparseVm = buildWave39CourtMechsViewModel(sparse);
    check(JSON.stringify(sparse) === sparseBefore, 'buildWave39CourtMechsViewModel performs ZERO mutation on sparse state');
    check(!sparseVm.court.canIssueFirstMandate, 'Sparse state with zero pawns disables first mandate cleanly');

    // Populated livingExpansion.norlandCourt
    const rich = makeWave39Colony(390102, 6);
    attachRichNorlandCourt(rich);
    rich.deepTechUnlocked = ['biotech_gestation'];
    const richBefore = JSON.stringify(rich);
    const richVm = buildWave39CourtMechsViewModel(rich);
    check(JSON.stringify(rich) === richBefore, 'buildWave39CourtMechsViewModel performs ZERO mutation on populated livingExpansion.norlandCourt');
    check(richVm.court.activeMandateCount === 1 && richVm.court.expiredMandateCount === 1, 'Evaluates active and expired 3-day steward mandates accurately');
    check(richVm.court.activeSchemerCount === 1 && richVm.court.loyaltyWarningCount === 1, 'Detects active schemer and loyalty warning');
    const schemerVm = richVm.court.nobles.find((n) => n.isSchemer);
    check(
      Boolean(schemerVm && schemerVm.bribeTargetLabel === 'Rival Faction' && schemerVm.longingWarning && schemerVm.canCounterPlot),
      'Schemer noble formats bribe target without snake_case, flags companion longing, and enables Counter-Plot'
    );
    check(richVm.court.mortalLossRiskCount === 1, 'Flags sole-master Knowledge Book with 0 backup copies as Mortal-Loss Risk');
    const riskyBook = richVm.court.books.find((b) => b.id === 'book-vault-metal');
    check(
      Boolean(riskyBook?.mortalLossWarning && riskyBook.riskLabel === 'Sole-Master Mortal-Loss Risk' && riskyBook.doctrineLabel === 'Vault Metallurgy'),
      'Knowledge Book mortal-loss warning humanizes doctrine ID and displays risk label'
    );
    check(richVm.mechBay.techUnlocked && richVm.mechBay.mechs.every((m) => m.canGestate), 'Unlocking biotech_gestation enables Agrihand, Lifter, and Constructoid gestation');
  }

  // -------------------------------------------------------------------------
  // 2. 1-Tap Steward Mandate Renew, Paid Counter-Plot & Book Transcription
  // -------------------------------------------------------------------------
  {
    const state = makeWave39Colony(390201, 6);
    attachRichNorlandCourt(state);

    // Renew expired mandate
    const expiredId = state.pawns[1].id;
    const renewRes = renewStewardMandateAction(state, expiredId);
    check(renewRes.ok && renewRes.mandate?.expiresDay === state.day + 3, '1-tap Renew extends expired steward mandate by 3 days');
    const afterRenewVm = buildWave39CourtMechsViewModel(state);
    check(afterRenewVm.court.activeMandateCount === 2 && afterRenewVm.court.expiredMandateCount === 0, 'Renewed mandate becomes Active (+18% output)');

    // Counter-Plot zero-freebie check when Silver < 40
    state.resources.silver = WAVE39_COUNTER_PLOT_SILVER_COST - 1;
    const brokePlot = executeCourtCounterPlotAction(state, expiredId);
    check(!brokePlot.ok && brokePlot.silverSpent === 0, 'Counter-Plot rejected when Silver < 40 (zero freebies)');
    check(state.resources.silver === WAVE39_COUNTER_PLOT_SILVER_COST - 1, 'Silver unchanged after rejected Counter-Plot');

    // Paid Counter-Plot
    state.resources.silver = 120;
    const paidPlot = executeCourtCounterPlotAction(state, expiredId);
    check(paidPlot.ok && paidPlot.silverSpent === WAVE39_COUNTER_PLOT_SILVER_COST, 'Paid Counter-Plot spends real 40 Silver');
    check(state.resources.silver === 80, 'Colony treasury Silver debited by 40');
    check(paidPlot.coupPlotProgress === 0, 'Paid Counter-Plot neutralizes coup plot progress to 0%');
    const afterPlotVm = buildWave39CourtMechsViewModel(state);
    check(afterPlotVm.court.activeSchemerCount === 0, 'Schemer count drops to 0 after Counter-Plot');

    // Knowledge Book Transcription (zero-freebie + clears mortal-loss risk)
    state.resources.wood = WAVE39_BOOK_TRANSCRIBE_WOOD_COST - 1;
    const brokeTranscribe = transcribeCourtBookAction(state, 'book-vault-metal');
    check(!brokeTranscribe.ok && brokeTranscribe.woodSpent === 0 && brokeTranscribe.silverSpent === 0, 'Book transcription rejected when Wood is insufficient (zero freebies)');

    state.resources.wood = 100;
    state.resources.silver = 80;
    const paidTranscribe = transcribeCourtBookAction(state, 'book-vault-metal');
    check(
      paidTranscribe.ok &&
        paidTranscribe.woodSpent === WAVE39_BOOK_TRANSCRIBE_WOOD_COST &&
        paidTranscribe.silverSpent === WAVE39_BOOK_TRANSCRIBE_SILVER_COST &&
        paidTranscribe.copies === 1,
      'Paid book transcription spends real 20 Wood & 10 Silver and creates 1 backup copy'
    );
    check(state.resources.wood === 80 && state.resources.silver === 70, 'Wood and Silver debited accurately after transcription');
    const afterBookVm = buildWave39CourtMechsViewModel(state);
    check(afterBookVm.court.mortalLossRiskCount === 0, 'Sole-master mortal-loss warning clears once a physical backup copy exists');
  }

  // -------------------------------------------------------------------------
  // 3. Paid Biotech Helper Mech Gestation (Agrihand / Lifter / Constructoid)
  // -------------------------------------------------------------------------
  {
    const mechState = makeWave39Colony(390301, 6);

    // Locked tech -> zero freebies
    const lockedRes = gestateBiotechHelperMechAction(mechState, 'agrihand');
    check(!lockedRes.ok && lockedRes.steelSpent === 0 && lockedRes.componentSpent === 0, 'Mech gestation blocked when Biotech Gestation tech is locked');

    // Unlock tech, test insufficient resources
    mechState.deepTechUnlocked = ['biotech_gestation'];
    mechState.resources.steel = 20;
    mechState.resources.component = 1;
    const brokeMech = gestateBiotechHelperMechAction(mechState, 'lifter');
    check(!brokeMech.ok && brokeMech.steelSpent === 0 && brokeMech.componentSpent === 0, 'Mech gestation blocked when Steel/Components insufficient (zero freebies)');
    check(mechState.resources.steel === 20 && mechState.resources.component === 1, 'Resources unchanged after rejected mech gestation');

    // Paid gestation for Agrihand, Lifter, Constructoid
    mechState.resources.steel = 500;
    mechState.resources.component = 40;
    const g1 = gestateBiotechHelperMechAction(mechState, 'agrihand');
    const g2 = gestateBiotechHelperMechAction(mechState, 'lifter');
    const g3 = gestateBiotechHelperMechAction(mechState, 'constructoid');
    check(g1.ok && g1.steelSpent === 55 && g1.componentSpent === 4, 'Agrihand gestation spends real 55 Steel & 4 Components');
    check(g2.ok && g2.steelSpent === 55 && g2.componentSpent === 4, 'Lifter gestation spends real 55 Steel & 4 Components');
    check(g3.ok && g3.steelSpent === 55 && g3.componentSpent === 4, 'Constructoid gestation spends real 55 Steel & 4 Components');
    check(mechState.resources.steel === 500 - 165 && mechState.resources.component === 40 - 12, 'Colony Steel & Components debited for all 3 helper mechs');

    const mechVm = buildWave39CourtMechsViewModel(mechState);
    check(mechVm.mechBay.gestatingMechCount === 3 && mechVm.mechBay.totalCommittedMechs === 3, 'Mech Bay tracks 3 gestating helper mechs');

    // Cap enforcement at MAX_COLONY_HELPER_MECHS (6)
    gestateBiotechHelperMechAction(mechState, 'agrihand');
    gestateBiotechHelperMechAction(mechState, 'lifter');
    gestateBiotechHelperMechAction(mechState, 'constructoid');
    const steelAtCap = mechState.resources.steel;
    const compAtCap = mechState.resources.component;
    const overCap = gestateBiotechHelperMechAction(mechState, 'agrihand');
    check(!overCap.ok && overCap.steelSpent === 0 && overCap.componentSpent === 0, `Mech gestation blocked at ${MAX_COLONY_HELPER_MECHS}/${MAX_COLONY_HELPER_MECHS} cap with zero debit`);
    check(mechState.resources.steel === steelAtCap && mechState.resources.component === compAtCap, 'Resources unchanged when mech bay cap is full');
  }

  // -------------------------------------------------------------------------
  // 4. SSR Render Guard (react-dom/server.browser) & Mobile-First Static Audit
  // -------------------------------------------------------------------------
  {
    const ssrState = makeWave39Colony(390401, 6);
    attachRichNorlandCourt(ssrState);
    ssrState.deepTechUnlocked = ['biotech_gestation'];
    const beforeSsr = JSON.stringify(ssrState);
    const html = renderToStaticMarkup(React.createElement(CivicDynastyTab, { s: ssrState }));
    const afterSsr = JSON.stringify(ssrState);
    const visibleText = stripHtmlTags(html);

    check(beforeSsr === afterSsr, 'SSR render of CivicDynastyTab performs ZERO mutation on GameState');
    check(html.includes('data-testid="norland-court-mechs-card"'), 'SSR renders Norland Noble Court & Biotech Helper Mech Bay card');
    check(html.includes('data-testid="wave39-steward-mandates-section"'), 'SSR renders 3-Day Steward Mandates section');
    check(html.includes('data-testid="wave39-schemer-intrigue-section"'), 'SSR renders Noble Court & Schemer Intrigue section');
    check(html.includes('data-testid="wave39-knowledge-books-section"'), 'SSR renders Physical Knowledge Books section');
    check(html.includes('data-testid="wave39-biotech-mech-bay-section"'), 'SSR renders Biotech Helper Mech Bay section');
    check(visibleText.includes('Renew Mandate (3d)'), 'SSR renders 1-tap Renew Mandate button');
    check(visibleText.includes('Counter-Plot (40 Silver)'), 'SSR renders paid Counter-Plot button');
    check(visibleText.includes('Rival Faction'), 'SSR displays humanized bribe target Rival Faction');
    check(visibleText.includes('Sole-Master Mortal-Loss Risk'), 'SSR renders Sole-Master Mortal-Loss Risk warning');
    check(visibleText.includes('Agrihand') && visibleText.includes('Lifter') && visibleText.includes('Constructoid'), 'SSR renders Agrihand, Lifter, and Constructoid mechs');
    check(visibleText.includes('Gestate Agrihand') && visibleText.includes('Gestate Lifter') && visibleText.includes('Gestate Constructoid'), 'SSR renders paid Gestate buttons for all 3 helper mechs');
    check(!FORBIDDEN_NON_ENGLISH_UI.test(visibleText), 'SSR visible text is 100% English');
    check(!RAW_SNAKE_LEAK_RE.test(visibleText), 'SSR visible text contains ZERO raw snake_case identifiers');

    // Static source audit on the Wave 39 card block in CivicDynastyTab.tsx
    const filePath = path.resolve(process.cwd(), 'src/components/CivicDynastyTab.tsx');
    const source = fs.readFileSync(filePath, 'utf8');
    const w39Start = source.indexOf('data-testid="norland-court-mechs-card"');
    const w32Start = source.indexOf('data-testid="government-regimes-civil-war-card"');
    check(w39Start > 0 && w32Start > w39Start, 'Wave 39 card block is cleanly placed before Wave 32 cards');

    const w39Block = source.slice(w39Start, w32Start);
    check(w39Block.includes('flex-col sm:flex-row'), 'Wave 39 card headers use flex-col sm:flex-row for 390x844 & 844x390');
    const buttons = extractJsxButtonOpenTags(w39Block);
    check(buttons.length >= 7, `Found ${buttons.length} interactive buttons inside Wave 39 card`);
    check(buttons.every((tag) => /min-h-\[44px\]/.test(tag)), 'Every Wave 39 button enforces min-h-[44px] touch target');
    check(buttons.every((tag) => tag.includes('disabled:text-slate-400')), 'Every Wave 39 button enforces accessible disabled:text-slate-400');
    check(!/\bMath\.random\b/.test(w39Block), 'Wave 39 card contains ZERO Math.random calls');
    check(!source.includes('liveRuntimeBridge'), 'CivicDynastyTab.tsx has ZERO dependency on liveRuntimeBridge.ts');
  }

  const total = passed + failed;
  const summary =
    failed === 0
      ? `Wave 39 Norland Court & Biotech Mechs UI: ${passed}/${total} checks passed.`
      : `Wave 39 Norland Court & Biotech Mechs UI: ${passed}/${total} passed, ${failed} failed (${failures.join('; ')})`;

  if (failed > 0) {
    throw new Error(summary);
  }
  return { passed, failed, total, summary };
}

const isDirectCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectCli) {
  const res = runWave39CourtMechsUiTests();
  console.log(res.summary);
}
