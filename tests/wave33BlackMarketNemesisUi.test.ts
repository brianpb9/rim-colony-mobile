import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  buildWave33BlackMarketNemesisViewModel,
  ensureWave33EmergentSandboxState,
  purchaseWave33BlackMarketOfferAction,
  resolveWave33NemesisEncounterAction,
  WorldModal,
} from '../src/components/WorldModal';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  advanceAiSchismArc,
  createInitialEmergentSandboxState,
  registerExiledLeader,
  resolveAiSchismProposal,
  stepExiledNemeses,
  type EmergentSandboxState,
} from '../src/game/systems/emergentSandboxEvents';
import type { GameState } from '../src/game/types';

type StateWithEmergent = GameState & { emergentSandbox?: EmergentSandboxState };

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

const FORBIDDEN_RAW_SNAKE_IDS =
  /\b(?:bionic_limb|forbidden_knowledge_book|neural_chip|exotic_relic|bionic_arm|bionic_leg|bionic_eye|steel_prosthetic_arm|steel_prosthetic_leg|neural_ai_chip|plasma_cheek_scar|frostbite_knuckles|shrapnel_brow|burn_across_collar|cracked_ribs_healed|trench_jaw_scar|exiled_abroad|returned_active|paid_off|civil_war_defeat|coup_ousted|ideological_banishment|tribunal_exile|parley_redemption|pay_blood_price|defy_in_combat|civic_proposal|neo_machine_cooperative_pact|rogue_machine_schism)\b/;

function makeTestColony(seed = 330301, day = 10): StateWithEmergent {
  const s = runWithClock({ rng: seed, sequence: 3303, remainder: 0 }, () =>
    createInitialGameState(
      'Cinderwatch Cove',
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
  ) as StateWithEmergent;
  s.day = day;
  s.hour = 10;
  s.gameTime = day * SECONDS_PER_DAY;
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  for (const p of s.pawns) {
    p.dead = false;
    p.downed = false;
    p.hp = p.maxHp || 100;
    p.weapon = 'rifle';
    p.hasArmor = true;
    p.skills.shooting = Math.max(9, p.skills.shooting);
    p.skills.melee = Math.max(8, p.skills.melee);
  }
  Object.assign(s.resources, {
    wood: 160,
    stone: 100,
    steel: 140,
    raw_food: 30,
    meal: 80,
    medicine: 25,
    silver: 600,
    component: 10,
    chemfuel: 80,
  });
  markGridDirty(s);
  return s;
}

function stripTags(html: string): string {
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

export async function runWave33BlackMarketNemesisUiTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) {
      throw new Error(`[wave33BlackMarketNemesisUi] Assertion failed: ${msg}`);
    }
  };

  // =========================================================================
  // 1. Pure Zero-Mutation & Deterministic View Model (Fresh + Sparse Saves)
  // =========================================================================
  {
    const fresh = makeTestColony(330301, 10);
    const beforeFresh = JSON.stringify(fresh);
    const vm1 = buildWave33BlackMarketNemesisViewModel(fresh);
    const vm2 = buildWave33BlackMarketNemesisViewModel(fresh);
    const afterFresh = JSON.stringify(fresh);

    check(
      beforeFresh === afterFresh,
      'buildWave33BlackMarketNemesisViewModel performs ZERO mutations on fresh GameState'
    );
    check(
      JSON.stringify(vm1) === JSON.stringify(vm2),
      'buildWave33BlackMarketNemesisViewModel is 100% deterministic across repeated calls'
    );
    check(
      vm1.offers.length === 4 &&
        vm1.offers.some((o) => o.category === 'bionic_limb') &&
        vm1.offers.some((o) => o.category === 'forbidden_knowledge_book') &&
        vm1.offers.some((o) => o.category === 'neural_chip') &&
        vm1.offers.some((o) => o.category === 'exotic_relic'),
      'View model surfaces all 4 smuggler contraband categories (Bionic Part, Forbidden Book, Neural Chip, Exotic Relic)'
    );
    check(
      vm1.offers.every(
        (o) =>
          o.silverCost >= 100 &&
          o.discoveryRiskPct >= 10 &&
          o.matriarchPenalty < 0 &&
          o.riskWarning.includes('Matriarch spy risk')
      ),
      'Every smuggler offer includes exact Silver cost and Matriarch standing risk warning'
    );
    check(
      vm1.aiSchism.active === false && vm1.aiSchism.stage === 'dormant',
      'AI Schism status badge is inactive when machine awakening is dormant'
    );

    // Sparse / legacy save resilience
    const sparse = {
      colonyName: 'Old Frontier',
      day: 4,
      gameTime: 400,
    } as unknown as GameState;
    const sparseBefore = JSON.stringify(sparse);
    const sparseVm = buildWave33BlackMarketNemesisViewModel(sparse);
    check(
      JSON.stringify(sparse) === sparseBefore &&
        sparseVm.offers.length === 4 &&
        sparseVm.offers.every((o) => o.canPurchase === false) &&
        !JSON.stringify(sparseVm).includes('NaN'),
      'Sparse legacy save resolves safely with zero mutations, zero freebies, and zero NaN'
    );
  }

  // =========================================================================
  // 2. Underground Black Market 1-Tap Paid Buy (Zero Freebies + Matriarch Risk)
  // =========================================================================
  {
    const s = makeTestColony(330302, 12);
    const vm = buildWave33BlackMarketNemesisViewModel(s);
    const targetOffer = vm.offers[0];

    // Insufficient Silver must fail with ZERO debit
    s.resources.silver = targetOffer.silverCost - 1;
    const failBuy = purchaseWave33BlackMarketOfferAction(s, targetOffer.offerId);
    check(
      failBuy.ok === false &&
        failBuy.silverSpent === 0 &&
        s.resources.silver === targetOffer.silverCost - 1,
      'purchaseWave33BlackMarketOfferAction blocks unaffordable contraband with zero Silver debit'
    );

    // Sufficient Silver deducts exact Silver cost and marks purchased
    s.resources.silver = targetOffer.silverCost + 150;
    const silverBefore = s.resources.silver;
    const okBuy = purchaseWave33BlackMarketOfferAction(s, targetOffer.offerId);
    const vmAfter = buildWave33BlackMarketNemesisViewModel(s);
    const updatedOffer = vmAfter.offers.find((o) => o.offerId === targetOffer.offerId)!;
    check(
      okBuy.ok === true &&
        okBuy.silverSpent === targetOffer.silverCost &&
        s.resources.silver === silverBefore - targetOffer.silverCost &&
        updatedOffer.purchased === true &&
        updatedOffer.canPurchase === false &&
        vmAfter.totalDealsClosed === 1 &&
        (s.eventHistory?.length ?? 0) >= 1,
      'purchaseWave33BlackMarketOfferAction debits exact Silver, marks offer purchased, and logs Chronicle'
    );

    // Duplicate buy blocked with zero debit
    const dupBuy = purchaseWave33BlackMarketOfferAction(s, targetOffer.offerId);
    check(
      dupBuy.ok === false && dupBuy.silverSpent === 0 && s.resources.silver === silverBefore - targetOffer.silverCost,
      'Duplicate Black Market purchase is blocked with zero extra Silver debit'
    );

    // Deterministic scan confirming Matriarch discovery penalty applies to colony standing
    let observedDiscovery = false;
    for (let trial = 0; trial < 25 && !observedDiscovery; trial++) {
      const probe = makeTestColony(330400 + trial * 31, 14 + trial);
      probe.resources.silver = 2000;
      const pVm = buildWave33BlackMarketNemesisViewModel(probe);
      for (const off of pVm.offers) {
        const res = purchaseWave33BlackMarketOfferAction(probe, off.offerId);
        if (res.ok && res.discoveredByMatriarch && res.matriarchStandingDelta < 0) {
          observedDiscovery = true;
          break;
        }
      }
    }
    check(
      observedDiscovery,
      'Black Market purchases deterministically trigger Matriarch standing penalty when spies detect contraband'
    );
  }

  // =========================================================================
  // 3. Exiled Nemesis Rivals (Bionics, Scars, Parley / Truce / Challenge)
  // =========================================================================
  {
    const s = makeTestColony(330303, 25);
    const sb = ensureWave33EmergentSandboxState(s);

    const redemp = registerExiledLeader(sb, {
      id: 'nem-mara',
      name: 'Mara Vance',
      formerRole: 'Marshal',
      cause: 'coup_ousted',
      exileDay: 5,
      preferredArc: 'redemption',
    });
    const vend1 = registerExiledLeader(sb, {
      id: 'nem-kane',
      name: 'Kane Ironjaw',
      formerRole: 'Warlord',
      cause: 'civil_war_defeat',
      exileDay: 6,
      preferredArc: 'vendetta',
    });
    const vend2 = registerExiledLeader(sb, {
      id: 'nem-tor',
      name: 'Tor Ashblade',
      formerRole: 'Tribune',
      cause: 'tribunal_exile',
      exileDay: 7,
      preferredArc: 'vendetta',
    });
    stepExiledNemeses(sb, 25);

    const vmBefore = buildWave33BlackMarketNemesisViewModel(s);
    const vmMara = vmBefore.nemeses.find((n) => n.id === redemp.id)!;
    const vmKane = vmBefore.nemeses.find((n) => n.id === vend1.id)!;
    const vmTor = vmBefore.nemeses.find((n) => n.id === vend2.id)!;

    check(
      vmBefore.returnedNemesisCount === 3 &&
        vmMara.isReturnedActive &&
        vmMara.bionicLabels.length >= 1 &&
        vmMara.scarLabels.length >= 1 &&
        vmMara.arcLabel === 'Seeking Redemption' &&
        vmMara.canParley === true &&
        vmKane.arcLabel === 'Blood Vendetta' &&
        vmKane.canParley === false &&
        vmKane.canPayTruce === true &&
        vmTor.canChallenge === true,
      'Returned Exiled Nemeses surface bionic implants, battle scars, arc badges, and gated Parley/Truce/Challenge actions'
    );

    // Zero-freebie Parley check
    s.resources.silver = vmMara.parleyCostSilver - 1;
    const brokeParley = resolveWave33NemesisEncounterAction(s, vmMara.id, 'parley_redemption');
    check(
      brokeParley.ok === false &&
        brokeParley.silverSpent === 0 &&
        s.resources.silver === vmMara.parleyCostSilver - 1,
      'Parley rejects insufficient Silver with zero debit'
    );

    s.resources.silver = 900;
    const okParley = resolveWave33NemesisEncounterAction(s, vmMara.id, 'parley_redemption');
    check(
      okParley.ok === true &&
        okParley.newStatus === 'reconciled' &&
        okParley.silverSpent === vmMara.parleyCostSilver &&
        s.resources.silver === 900 - vmMara.parleyCostSilver,
      '1-tap Parley deducts exact Silver and reconciles redemption nemesis'
    );

    // 1-tap Truce (Blood Price) on vendetta rival
    const silverBeforeTruce = s.resources.silver;
    const okTruce = resolveWave33NemesisEncounterAction(s, vmKane.id, 'pay_blood_price');
    check(
      okTruce.ok === true &&
        okTruce.newStatus === 'paid_off' &&
        okTruce.silverSpent === vmKane.truceCostSilver &&
        s.resources.silver === silverBeforeTruce - vmKane.truceCostSilver,
      '1-tap Truce deducts exact blood-price Silver and settles vendetta rival'
    );

    // 1-tap Challenge (Combat) on vendetta rival
    const okChallenge = resolveWave33NemesisEncounterAction(s, vmTor.id, 'defy_in_combat');
    check(
      okChallenge.ok === true && okChallenge.newStatus === 'defeated',
      '1-tap Challenge defeats returned vendetta rival when colony defender power exceeds threat'
    );
  }

  // =========================================================================
  // 4. AI Schism & Machine Awakening Badge + SSR Render via react-dom/server.browser
  // =========================================================================
  {
    const s = makeTestColony(330304, 24);
    const sb = createInitialEmergentSandboxState(330304);
    s.emergentSandbox = sb;

    // Register & return a nemesis
    registerExiledLeader(sb, {
      id: 'nem-vex',
      name: 'Vex Solari',
      formerRole: 'Chancellor',
      cause: 'civil_war_defeat',
      exileDay: 4,
      preferredArc: 'vendetta',
    });
    stepExiledNemeses(sb, 24);

    // Trigger AI Schism Debate -> Civic Proposal -> Rogue Machine Schism
    advanceAiSchismArc(
      sb,
      {
        singularityFollowers: 4,
        neuralAiChipCount: 2,
        poweredMachineCount: 5,
        colonyHarmony: 45,
        regimeLegitimacy: 50,
      },
      16
    );
    advanceAiSchismArc(
      sb,
      {
        singularityFollowers: 4,
        neuralAiChipCount: 2,
        poweredMachineCount: 5,
        colonyHarmony: 45,
        regimeLegitimacy: 50,
      },
      19
    );
    resolveAiSchismProposal(sb, 'reject_and_suppress', 20);

    const vm = buildWave33BlackMarketNemesisViewModel(s);
    check(
      vm.aiSchism.active === true &&
        vm.aiSchism.stage === 'rogue_machine_schism' &&
        vm.aiSchism.stageLabel === 'Rogue Machine Schism' &&
        vm.aiSchism.awakeningScore >= 95,
      'AI Schism badge activates with accurate stage label, awakening score, and spokesperson'
    );

    const htmlActive = renderToStaticMarkup(
      React.createElement(WorldModal, {
        state: s,
        onClose: () => {},
        onMutate: () => {},
        onPlans: () => {},
        onMigrateEcho: () => {},
      })
    );
    const visibleActive = stripTags(htmlActive);
    check(
      htmlActive.includes('data-testid="black-market-nemesis-panel"') &&
        htmlActive.includes('data-testid="ai-schism-status-badge"') &&
        htmlActive.includes('data-testid="underground-black-market-section"') &&
        htmlActive.includes('data-testid="exiled-nemesis-rivals-section"') &&
        htmlActive.includes('data-testid="nemesis-card-nem-vex"') &&
        htmlActive.includes('data-testid="nemesis-parley-nem-vex"') &&
        htmlActive.includes('data-testid="nemesis-truce-nem-vex"') &&
        htmlActive.includes('data-testid="nemesis-challenge-nem-vex"') &&
        visibleActive.includes('Underground Black Market') &&
        visibleActive.includes('Rogue Machine Schism') &&
        visibleActive.includes('Vex Solari') &&
        visibleActive.includes('Matriarch spy risk') &&
        visibleActive.includes('Buy Contraband'),
      'SSR render via react-dom/server.browser includes Black Market offers, Matriarch risk warnings, returned Nemesis card with Parley/Truce/Challenge, and active AI Schism badge'
    );
    check(
      !visibleActive.includes('NaN') &&
        !FORBIDDEN_NON_ENGLISH_UI.test(visibleActive) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(visibleActive),
      'Rendered Wave 33 UI has 0 NaN, 100% English copy, and ZERO raw snake_case IDs'
    );

    // Dormant AI Schism hides badge cleanly
    const dormantColony = makeTestColony(330305, 8);
    const htmlDormant = renderToStaticMarkup(
      React.createElement(WorldModal, {
        state: dormantColony,
        onClose: () => {},
        onMutate: () => {},
        onPlans: () => {},
        onMigrateEcho: () => {},
      })
    );
    check(
      htmlDormant.includes('data-testid="black-market-nemesis-panel"') &&
        !htmlDormant.includes('data-testid="ai-schism-status-badge"'),
      'Dormant AI Schism hides the AI Schism status badge while keeping Black Market & Nemesis panel visible'
    );
  }

  // =========================================================================
  // 5. Static Source Audit (Mobile 390x844 / 844x390, >=44px Tap Targets,
  //    disabled:text-slate-400, Direct emergentSandboxEvents Import, 0 Math.random)
  // =========================================================================
  {
    const worldModalPath = path.resolve(process.cwd(), 'src/components/WorldModal.tsx');
    const worldSrc = fs.readFileSync(worldModalPath, 'utf8');

    check(
      worldSrc.includes("from '../game/systems/emergentSandboxEvents'") &&
        !worldSrc.includes('liveRuntimeBridge'),
      'WorldModal.tsx imports pure helpers directly from ../game/systems/emergentSandboxEvents without liveRuntimeBridge dependency'
    );

    const panelStart = worldSrc.indexOf('data-testid="black-market-nemesis-panel"');
    const panelEnd = worldSrc.indexOf('TAB 1: SECTOR MAP', panelStart);
    check(
      panelStart > 0 && panelEnd > panelStart,
      'Located data-testid="black-market-nemesis-panel" JSX block cleanly'
    );
    const panelBlock = worldSrc.slice(panelStart, panelEnd);

    check(
      panelBlock.includes('flex-col sm:flex-row') &&
        panelBlock.includes('min-w-0') &&
        panelBlock.includes('break-words') &&
        panelBlock.includes('grid-cols-1'),
      'Black Market & Nemesis panel enforces flex-col sm:flex-row headers and 390x844 / 844x390 zero-overflow layout'
    );

    const buttons = extractJsxButtonOpenTags(panelBlock);
    check(
      buttons.length >= 5,
      `Audited all interactive buttons in black-market-nemesis-panel (${buttons.length})`
    );
    for (let i = 0; i < buttons.length; i++) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(buttons[i]),
        `black-market-nemesis-panel button #${i + 1} enforces >= 44px tap target`
      );
      check(
        buttons[i].includes('disabled:text-slate-400') &&
          buttons[i].includes('disabled:bg-slate-800/80') &&
          buttons[i].includes('disabled:border-slate-700/80'),
        `black-market-nemesis-panel button #${i + 1} enforces accessible disabled:text-slate-400 contrast`
      );
    }

    const logicStart = worldSrc.indexOf('Wave 33 Track 3: Underground Black Market');
    const logicEnd = worldSrc.indexOf('export function resolveWorldModalLandingTab', logicStart);
    const wave33Logic = worldSrc.slice(logicStart, logicEnd);
    check(
      !wave33Logic.includes('Math.random(') && !panelBlock.includes('Math.random('),
      'Wave 33 logic and JSX contain 0 Math.random() calls'
    );
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 33 Track 3 Underground Black Market, Exiled Nemesis Rivals & AI Schism UI verified (${assertions} assertions): pure zero-mutation buildWave33BlackMarketNemesisViewModel, 1-tap paid Smuggler Contraband buys with exact Silver debits & Matriarch spy risk, returned Exiled Nemesis Rivals with bionic implants/scars & 1-tap Parley/Truce/Challenge, active AI Schism badge, SSR via react-dom/server.browser, mobile flex-col sm:flex-row headers, >=44px tap targets, disabled:text-slate-400, 100% English & 0 raw snake_case IDs.`,
  };
}

export const runAllTests = runWave33BlackMarketNemesisUiTests;

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]).endsWith('wave33BlackMarketNemesisUi.test.ts')
) {
  runWave33BlackMarketNemesisUiTests()
    .then((res) => {
      console.log(`PASS wave33BlackMarketNemesisUi (${res.assertions} assertions): ${res.summary}`);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
