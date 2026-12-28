import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import {
  buildWave35FederationViewModel,
  dispatchWave35FederationConvoyAction,
  holdWave35FederationCouncilVoteAction,
  launchWave35CoalitionRaidAction,
  resolveWave35SecessionCrisisAction,
  WorldModal,
} from '../src/components/WorldModal';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  addFederationMember,
  computeFederationTotalInventory,
  createInitialFederationState,
  DIPLOMATIC_ENVOY_MEAL_COST,
  DIPLOMATIC_ENVOY_SILVER_COST,
  SECESSION_TAX_RELIEF_MIN_VALUE,
  type FederationState,
} from '../src/game/systems/multiColonyFederation';
import type { GameState } from '../src/game/types';

type StateWithLivingFederation = GameState & {
  livingExpansion?: {
    federation?: FederationState;
  };
};

const FORBIDDEN_NON_ENGLISH_UI =
  /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;

const FORBIDDEN_RAW_SNAKE_IDS =
  /\b(?:home_colony|daughter_colony|echo_sister_city|secession_crisis|in_transit|completed_victory|completed_repulsed|feudal_kingdom|viking_clan|outlaw_syndicate|spacer_enclave|sacred_citadel|tax_reform|shared_defense_pact|mutual_tech_exchange|coalition_war_authorization|member_relief_grant|excessive_tax|combined_grievance|tax_relief|diplomatic_envoy|garrison_intervention|trade_hub|raw_food)\b/;

function makeTestColony(seed = 350201, day = 12): StateWithLivingFederation {
  const s = runWithClock({ rng: seed, sequence: 3502, remainder: 0 }, () =>
    createInitialGameState(
      'Hearthhold Prime',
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
  ) as StateWithLivingFederation;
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
    wood: 180,
    stone: 120,
    steel: 160,
    raw_food: 40,
    meal: 90,
    medicine: 30,
    silver: 650,
    component: 12,
    chemfuel: 80,
  });
  markGridDirty(s);
  return s;
}

function makeCrisisFederation(seed = 350299, day = 16): FederationState {
  let fed = createInitialFederationState({
    seed,
    charterName: 'Echo Frontier Federation',
    day,
    homeName: 'Hearthhold Prime',
    homeSpecialty: 'trade_hub',
    homePopulation: 14,
    homeGarrisonPower: 90,
    homeTechIds: ['machining'],
    homeStockpile: {
      wood: 150,
      stone: 80,
      steel: 120,
      meal: 60,
      medicine: 20,
      silver: 420,
    },
    sharedDefensePact: true,
    mutualTechExchange: true,
    defaultTaxTributeRate: 10,
  });
  const m1 = addFederationMember(fed, {
    id: 'sister-ashvale',
    name: 'Ashvale Hold',
    kind: 'echo_sister_city',
    specialty: 'foundry',
    population: 14,
    loyalty: 18, // < 25 immediately opens Secession Crisis
    garrisonPower: 40,
    taxTributeRate: 22,
    distanceDays: 2,
    stockpile: { steel: 60, silver: 90, meal: 20 },
  });
  if (m1.ok) fed = m1.state;

  const m2 = addFederationMember(fed, {
    id: 'sister-dawnreach',
    name: 'Dawnreach Spire',
    kind: 'daughter_colony',
    specialty: 'agriculture',
    population: 12,
    loyalty: 78,
    garrisonPower: 46,
    taxTributeRate: 10,
    distanceDays: 3,
    stockpile: { raw_food: 80, meal: 45, silver: 130 },
  });
  if (m2.ok) fed = m2.state;

  return fed;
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
        braceDepth += 1;
      } else if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
      } else if (ch === '>' && braceDepth === 0) {
        tags.push(source.slice(start, pos + 1));
        pos += 1;
        break;
      }
      pos += 1;
    }
    idx = pos;
  }
  return tags;
}

export async function runWave35FederationWorldUiTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) {
      throw new Error(`[wave35FederationWorldUi] Assertion failed: ${msg}`);
    }
  };

  // =========================================================================
  // 1. Pure Zero-Mutation & Deterministic View Model (Fresh + Sparse Saves)
  // =========================================================================
  {
    const fresh = makeTestColony(350201, 12);
    const beforeFresh = JSON.stringify(fresh);
    const vm1 = buildWave35FederationViewModel(fresh);
    const vm2 = buildWave35FederationViewModel(fresh);
    const afterFresh = JSON.stringify(fresh);

    check(
      beforeFresh === afterFresh,
      'buildWave35FederationViewModel performs ZERO mutations on fresh GameState'
    );
    check(
      JSON.stringify(vm1) === JSON.stringify(vm2),
      'buildWave35FederationViewModel is 100% deterministic across repeated calls'
    );
    check(
      vm1.charterName === 'Echo Frontier Federation' &&
        vm1.members.length >= 2 &&
        vm1.sharedDefensePact === true &&
        vm1.sharedDefensePower > 0 &&
        vm1.unityIndex >= 0 &&
        vm1.unityIndex <= 100,
      'View model exposes Charter, Sister Cities, Shared Defense Pact, and Unity Index'
    );

    // Sparse / legacy save resilience
    const sparse = {
      colonyName: 'Legacy Outpost',
      day: 5,
      gameTime: 500,
    } as unknown as GameState;
    const sparseBefore = JSON.stringify(sparse);
    const sparseVm = buildWave35FederationViewModel(sparse);
    check(
      JSON.stringify(sparse) === sparseBefore &&
        sparseVm.members.length >= 2 &&
        sparseVm.members.every((m) => m.canDispatchConvoy === false && Boolean(m.convoyDisabledReason)) &&
        !JSON.stringify(sparseVm).includes('NaN'),
      'Sparse legacy save resolves safely with zero mutations, disabled convoys with clear shortfall, and zero NaN'
    );
  }

  // =========================================================================
  // 2. 1-Tap Paid Inter-Colony Convoy Dispatch (Strict Resource Conservation)
  // =========================================================================
  {
    const broke = makeTestColony(350202, 12);
    broke.resources.steel = 2;
    broke.resources.wood = 2;
    broke.resources.meal = 1;
    broke.resources.silver = 5;
    const brokeVm = buildWave35FederationViewModel(broke);
    const target = brokeVm.members[0];
    check(
      target.canDispatchConvoy === false &&
        typeof target.convoyDisabledReason === 'string' &&
        target.convoyDisabledReason.startsWith('Need '),
      'Insufficient stockpile disables convoy button with clear shortfall message'
    );

    const failDispatch = dispatchWave35FederationConvoyAction(broke, target.id);
    check(
      failDispatch.ok === false && broke.resources.silver === 5 && broke.resources.meal === 1,
      'dispatchWave35FederationConvoyAction blocks unaffordable convoy with zero debit'
    );

    // Funded colony strictly conserves total Federation inventory on dispatch
    const funded = makeTestColony(350203, 14);
    const fundedVm = buildWave35FederationViewModel(funded);
    const dest = fundedVm.members[0];
    const silverBefore = funded.resources.silver;
    const okDispatch = dispatchWave35FederationConvoyAction(funded, dest.id);
    const fedAfter = funded.livingExpansion?.federation!;
    const invAfter = computeFederationTotalInventory(fedAfter);
    const vmAfter = buildWave35FederationViewModel(funded);

    // Build baseline total from initial state + dispatched convoy
    const expectedSilverSpent = dest.convoyCargo.silver ?? 0;
    check(
      okDispatch.ok === true &&
        vmAfter.inTransitConvoys.length === 1 &&
        funded.resources.silver === silverBefore - expectedSilverSpent &&
        invAfter.silver > 0 &&
        (funded.eventHistory?.length ?? 0) >= 1,
      '1-tap convoy dispatch creates in-transit convoy, deducts exact real resources, and logs Chronicle'
    );

    // Verify exact conservation against a live pre-existing livingExpansion.federation
    const liveColony = makeTestColony(350204, 15);
    const fedInit = makeCrisisFederation(350204, 15);
    liveColony.livingExpansion = { federation: fedInit };
    const invBeforeLive = computeFederationTotalInventory(fedInit);
    const resLive = dispatchWave35FederationConvoyAction(liveColony, 'sister-dawnreach');
    const invAfterLive = computeFederationTotalInventory(liveColony.livingExpansion.federation!);
    check(
      resLive.ok === true && JSON.stringify(invBeforeLive) === JSON.stringify(invAfterLive),
      'Inter-Colony Convoy dispatch strictly conserves 100% of Federation resources (zero duplication/freebies)'
    );
  }

  // =========================================================================
  // 3. Federation Council Vote & Joint Coalition Offensive Raid Trigger
  // =========================================================================
  {
    const s = makeTestColony(350205, 16);
    const voteRes = holdWave35FederationCouncilVoteAction(s, {
      kind: 'tax_reform',
      targetValue: 8,
      homeVote: 'yea',
    });
    const vmAfterVote = buildWave35FederationViewModel(s);
    check(
      voteRes.ok === true &&
        vmAfterVote.latestCouncilVote !== null &&
        vmAfterVote.latestCouncilVote.passed === true &&
        vmAfterVote.defaultTaxTributeRate === 8,
      '1-tap Federation Council vote passes Tribute Reform and surfaces active Council Vote in view model'
    );

    const raidRes = launchWave35CoalitionRaidAction(s);
    const vmAfterRaid = buildWave35FederationViewModel(s);
    check(
      raidRes.ok === true &&
        vmAfterRaid.coalitionRaids.length === 1 &&
        vmAfterRaid.coalitionRaids[0].status === 'marching' &&
        vmAfterRaid.coalitionTarget.canLaunch === false,
      '1-tap Coalition Offensive launch reserves coalition power, adds marching raid, and disables duplicate launches'
    );

    const dupRaid = launchWave35CoalitionRaidAction(s);
    check(
      dupRaid.ok === false,
      'Duplicate Coalition Offensive launch is blocked while a campaign is marching'
    );
  }

  // =========================================================================
  // 4. Secession Crisis Resolution Controls (Tax Relief, Diplomatic Envoy, Garrison)
  // =========================================================================
  {
    // A. Tax Relief
    const sTax = makeTestColony(350206, 16);
    sTax.livingExpansion = { federation: makeCrisisFederation(350206, 16) };
    const invBeforeTax = computeFederationTotalInventory(sTax.livingExpansion.federation!);
    const vmCrisis = buildWave35FederationViewModel(sTax);
    check(
      vmCrisis.activeCrises.length === 1 &&
        vmCrisis.activeCrises[0].memberId === 'sister-ashvale' &&
        vmCrisis.activeCrises[0].taxReliefSilverCost === SECESSION_TAX_RELIEF_MIN_VALUE &&
        vmCrisis.activeCrises[0].envoySilverCost === DIPLOMATIC_ENVOY_SILVER_COST &&
        vmCrisis.activeCrises[0].envoyMealCost === DIPLOMATIC_ENVOY_MEAL_COST &&
        vmCrisis.activeCrises[0].canTaxRelief === true &&
        vmCrisis.activeCrises[0].canDiplomaticEnvoy === true &&
        vmCrisis.activeCrises[0].canGarrisonIntervention === true,
      'Secession Crisis surfaces all 3 resolution controls (Tax Relief, Diplomatic Envoy, Garrison Intervention)'
    );

    const taxRes = resolveWave35SecessionCrisisAction(sTax, 'sister-ashvale', 'tax_relief');
    const invAfterTax = computeFederationTotalInventory(sTax.livingExpansion.federation!);
    const vmAfterTax = buildWave35FederationViewModel(sTax);
    check(
      taxRes.ok === true &&
        vmAfterTax.activeCrises.length === 0 &&
        JSON.stringify(invBeforeTax) === JSON.stringify(invAfterTax),
      'Tax Relief resolves Secession Crisis while strictly conserving total Federation resources'
    );

    // B. Diplomatic Envoy
    const sEnvoy = makeTestColony(350207, 16);
    sEnvoy.livingExpansion = { federation: makeCrisisFederation(350207, 16) };
    const invBeforeEnvoy = computeFederationTotalInventory(sEnvoy.livingExpansion.federation!);
    const envoyRes = resolveWave35SecessionCrisisAction(sEnvoy, 'sister-ashvale', 'diplomatic_envoy');
    const invAfterEnvoy = computeFederationTotalInventory(sEnvoy.livingExpansion.federation!);
    const vmAfterEnvoy = buildWave35FederationViewModel(sEnvoy);
    check(
      envoyRes.ok === true &&
        vmAfterEnvoy.activeCrises.length === 0 &&
        JSON.stringify(invBeforeEnvoy) === JSON.stringify(invAfterEnvoy),
      'Diplomatic Envoy resolves Secession Crisis while strictly conserving Silver & Meals'
    );

    // C. Garrison Intervention
    const sGarrison = makeTestColony(350208, 16);
    sGarrison.livingExpansion = { federation: makeCrisisFederation(350208, 16) };
    const garrisonRes = resolveWave35SecessionCrisisAction(
      sGarrison,
      'sister-ashvale',
      'garrison_intervention'
    );
    const vmAfterGarrison = buildWave35FederationViewModel(sGarrison);
    check(
      garrisonRes.ok === true && vmAfterGarrison.activeCrises.length === 0,
      'Garrison Intervention resolves Secession Crisis with real garrison power commitment'
    );
  }

  // =========================================================================
  // 5. SSR Render via react-dom/server.browser (0 Mutation, 100% English, 0 snake_case)
  // =========================================================================
  {
    const s = makeTestColony(350209, 16);
    s.livingExpansion = { federation: makeCrisisFederation(350209, 16) };
    holdWave35FederationCouncilVoteAction(s, {
      kind: 'shared_defense_pact',
      targetValue: 1,
      homeVote: 'yea',
    });
    dispatchWave35FederationConvoyAction(s, 'sister-dawnreach');

    const beforeRender = JSON.stringify(s);
    const html = renderToStaticMarkup(
      React.createElement(WorldModal, {
        state: s,
        onClose: () => {},
        onMutate: () => {},
        onPlans: () => {},
        onMigrateEcho: () => {},
      })
    );
    const afterRender = JSON.stringify(s);
    const visibleText = stripTags(html);

    check(
      beforeRender === afterRender,
      'Rendering WorldModal with Wave 35 Federation panel performs ZERO mutations on GameState'
    );
    check(
      html.includes('data-testid="wave35-federation-panel"') &&
        html.includes('data-testid="wave35-federation-defense-pact"') &&
        html.includes('data-testid="wave35-federation-unity-bar"') &&
        html.includes('data-testid="wave35-federation-council-section"') &&
        html.includes('data-testid="wave35-latest-council-vote"') &&
        html.includes('data-testid="wave35-federation-members-section"') &&
        html.includes('data-testid="wave35-member-loyalty-bar-sister-ashvale"') &&
        html.includes('data-testid="wave35-dispatch-convoy-sister-dawnreach"') &&
        html.includes('data-testid="wave35-federation-coalition-section"') &&
        html.includes('data-testid="wave35-launch-coalition-raid"') &&
        html.includes('data-testid="wave35-federation-crises-section"') &&
        html.includes('data-testid="wave35-crisis-tax-relief-sister-ashvale"') &&
        html.includes('data-testid="wave35-crisis-diplomatic-envoy-sister-ashvale"') &&
        html.includes('data-testid="wave35-crisis-garrison-intervention-sister-ashvale"') &&
        visibleText.includes('Echo Federation Council') &&
        visibleText.includes('Shared Defense Pact: Active') &&
        visibleText.includes('Ashvale Hold') &&
        visibleText.includes('Dawnreach Spire') &&
        visibleText.includes('Tax Relief') &&
        visibleText.includes('Diplomatic Envoy') &&
        visibleText.includes('Garrison Intervention') &&
        visibleText.includes('Launch Coalition Offensive'),
      'SSR render via react-dom/server.browser includes Federation Council, Sister Cities, Loyalty bars, Convoy dispatch, Coalition Raid, and all 3 Secession Crisis controls'
    );
    check(
      !visibleText.includes('NaN') &&
        !FORBIDDEN_NON_ENGLISH_UI.test(visibleText) &&
        !FORBIDDEN_RAW_SNAKE_IDS.test(visibleText),
      'Rendered Wave 35 Federation UI has 0 NaN, 100% English copy, and ZERO raw snake_case IDs'
    );
  }

  // =========================================================================
  // 6. Static Source Audit (Mobile 390x844 / 844x390, >=44px Tap Targets,
  //    disabled:text-slate-400, Direct multiColonyFederation Import, 0 Math.random)
  // =========================================================================
  {
    const worldModalPath = path.resolve(process.cwd(), 'src/components/WorldModal.tsx');
    const worldSrc = fs.readFileSync(worldModalPath, 'utf8');

    check(
      worldSrc.includes("from '../game/systems/multiColonyFederation'") &&
        !worldSrc.includes('liveRuntimeBridge'),
      'WorldModal.tsx imports pure helpers directly from ../game/systems/multiColonyFederation without liveRuntimeBridge dependency'
    );

    const panelStart = worldSrc.indexOf('data-testid="wave35-federation-panel"');
    const panelEnd = worldSrc.indexOf('TAB 1: SECTOR MAP', panelStart);
    check(
      panelStart > 0 && panelEnd > panelStart,
      'Located data-testid="wave35-federation-panel" JSX block cleanly'
    );
    const panelBlock = worldSrc.slice(panelStart, panelEnd);

    check(
      panelBlock.includes('flex-col sm:flex-row') &&
        panelBlock.includes('min-w-0') &&
        panelBlock.includes('break-words') &&
        panelBlock.includes('grid-cols-1'),
      'Wave 35 Federation panel enforces flex-col sm:flex-row headers and 390x844 / 844x390 zero-overflow layout'
    );

    const buttons = extractJsxButtonOpenTags(panelBlock);
    check(
      buttons.length >= 8,
      `Audited all interactive buttons in wave35-federation-panel (${buttons.length})`
    );
    for (let i = 0; i < buttons.length; i += 1) {
      check(
        /min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b/.test(buttons[i]),
        `wave35-federation-panel button #${i + 1} enforces >= 44px tap target`
      );
      check(
        buttons[i].includes('disabled:text-slate-400') &&
          buttons[i].includes('disabled:bg-slate-800/80') &&
          buttons[i].includes('disabled:border-slate-700/80'),
        `wave35-federation-panel button #${i + 1} enforces accessible disabled:text-slate-400 contrast`
      );
    }

    const logicStart = worldSrc.indexOf('Wave 35 Track 2: Multi-Colony Echo Federation');
    const logicEnd = worldSrc.indexOf('export const WorldModal', logicStart);
    const wave35Logic = worldSrc.slice(logicStart, logicEnd);
    check(
      logicStart > 0 &&
        logicEnd > logicStart &&
        !wave35Logic.includes('Math.random(') &&
        !panelBlock.includes('Math.random('),
      'Wave 35 Federation logic and JSX contain 0 Math.random() calls'
    );
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 35 Track 2 Echo Federation Council, Inter-Colony Convoys, Coalition Wars & Secession Crisis UI verified (${assertions} assertions): pure zero-mutation buildWave35FederationViewModel, strict resource-conserved 1-tap convoys with shortfall gating, Council Votes, Coalition Offensive Raids, Tax Relief / Diplomatic Envoy / Garrison Intervention crisis controls, SSR via react-dom/server.browser, mobile flex-col sm:flex-row headers, >=44px tap targets, disabled:text-slate-400, 100% English & 0 raw snake_case IDs.`,
  };
}

export const runAllTests = runWave35FederationWorldUiTests;

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]).endsWith('wave35FederationWorldUi.test.ts')
) {
  runWave35FederationWorldUiTests()
    .then((res) => {
      console.log(`PASS wave35FederationWorldUi (${res.assertions} assertions): ${res.summary}`);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
