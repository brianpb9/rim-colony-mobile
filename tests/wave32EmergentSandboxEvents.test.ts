import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  AI_SCHISM_PACT_MODIFIERS,
  AI_SCHISM_ROGUE_MODIFIERS,
  BLACK_MARKET_CATALOG,
  EMERGENT_SANDBOX_SAVE_MAX_BYTES,
  FORBIDDEN_INVENTION_CATALOG,
  FORBIDDEN_INVENTION_IDS,
  NEMESIS_MAX_RETURN_DAYS,
  NEMESIS_MIN_RETURN_DAYS,
  ROGUE_SCHISM_PACIFY_COST,
  advanceAiSchismArc,
  buildEmergentAiMindEntries,
  buildEmergentChronicleDigest,
  buildEmergentSituationSummary,
  buildForbiddenInvention,
  checkForbiddenLabBreakthrough,
  createInitialEmergentSandboxState,
  deserializeEmergentSandbox,
  evaluateAiAwakeningScore,
  getEmergentColonyModifiers,
  pacifyRogueMachineSchism,
  purchaseBlackMarketOffer,
  refreshBlackMarketCove,
  registerExiledLeader,
  resolveAiSchismProposal,
  resolveNemesisEncounter,
  serializeEmergentSandbox,
  stepEmergentSandbox,
  stepExiledNemeses,
  toggleForbiddenInvention,
  type EmergentResourceBag,
} from '../src/game/systems/emergentSandboxEvents';

export async function runWave32EmergentSandboxEventsTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const failures: string[] = [];

  function check(cond: boolean, message: string): void {
    assertions++;
    if (!cond) {
      failures.push(`Assertion #${assertions} failed: ${message}`);
    }
  }

  // ==========================================================================
  // 0. Static Zero-Math.random Audit & Determinism Check
  // ==========================================================================
  {
    const modulePath = path.resolve(
      process.cwd(),
      'src/game/systems/emergentSandboxEvents.ts'
    );
    const source = await readFile(modulePath, 'utf8');
    check(
      !/Math\.random/.test(source),
      'emergentSandboxEvents.ts must contain zero Math.random() calls or references'
    );

    const a = createInitialEmergentSandboxState(4242);
    const b = createInitialEmergentSandboxState(4242);
    registerExiledLeader(a, {
      id: 'ex_1',
      name: 'Vorn',
      formerRole: 'Marshal',
      cause: 'coup_ousted',
      exileDay: 5,
    });
    registerExiledLeader(b, {
      id: 'ex_1',
      name: 'Vorn',
      formerRole: 'Marshal',
      cause: 'coup_ousted',
      exileDay: 5,
    });
    for (let day = 6; day <= 20; day++) {
      stepEmergentSandbox(a, {
        day,
        aiSchismTelemetry: { singularityFollowers: 3, neuralAiChipCount: 2, colonyHarmony: 70 },
        labContext: { activeResearchers: 2, labPowered: true, researchPointsAvailable: 90 },
      });
      stepEmergentSandbox(b, {
        day,
        aiSchismTelemetry: { singularityFollowers: 3, neuralAiChipCount: 2, colonyHarmony: 70 },
        labContext: { activeResearchers: 2, labPowered: true, researchPointsAvailable: 90 },
      });
    }
    check(
      serializeEmergentSandbox(a) === serializeEmergentSandbox(b),
      'Identical seeds and daily inputs must produce byte-for-byte identical serialized state'
    );
  }

  // ==========================================================================
  // 1. AI Schism & Autonomous Machine Awakening (Both Branches + Pacification)
  // ==========================================================================
  {
    // Below threshold stays dormant
    const stateA = createInitialEmergentSandboxState(1001);
    const lowScore = evaluateAiAwakeningScore({
      singularityFollowers: 1,
      neuralAiChipCount: 1,
    });
    check(lowScore < 95, `Low telemetry score (${lowScore}) should remain below schism threshold`);
    const dormantStep = advanceAiSchismArc(
      stateA,
      { singularityFollowers: 1, neuralAiChipCount: 1 },
      4
    );
    check(
      !dormantStep.changed && stateA.aiSchism.stage === 'dormant',
      'AI Schism must remain dormant below follower/chip threshold'
    );

    // Cross threshold -> Debate -> Civic Proposal -> Neo-Machine Cooperative Pact
    const debateStep = advanceAiSchismArc(
      stateA,
      { singularityFollowers: 4, neuralAiChipCount: 2, poweredMachineCount: 3, colonyHarmony: 72 },
      6
    );
    check(
      debateStep.changed && stateA.aiSchism.stage === 'debate',
      'Crossing Singularity followers + Neural AI Chip threshold must trigger Debate stage'
    );

    const proposalStep = advanceAiSchismArc(
      stateA,
      { singularityFollowers: 4, neuralAiChipCount: 2, poweredMachineCount: 3, colonyHarmony: 72 },
      8
    );
    check(
      proposalStep.changed && stateA.aiSchism.stage === 'civic_proposal',
      'Debate stage must advance to Civic Proposal after debate duration'
    );

    const pactRes = resolveAiSchismProposal(stateA, 'accept_cooperative_pact', 9);
    check(pactRes.ok, 'Accepting Cooperative Pact should succeed');
    check(
      stateA.aiSchism.stage === 'neo_machine_cooperative_pact',
      'State should enter neo_machine_cooperative_pact'
    );
    check(
      pactRes.matriarchStandingDelta === AI_SCHISM_PACT_MODIFIERS.matriarchStandingDelta &&
        pactRes.matriarchStandingDelta < 0,
      'Cooperative Pact must carry real negative Matriarch standing tradeoff'
    );
    const pactMods = getEmergentColonyModifiers(stateA);
    check(
      pactMods.researchMult === AI_SCHISM_PACT_MODIFIERS.researchMult &&
        pactMods.machineOutputMult === AI_SCHISM_PACT_MODIFIERS.machineOutputMult &&
        pactMods.powerDrawMult === AI_SCHISM_PACT_MODIFIERS.powerDrawMult,
      'Cooperative Pact must apply real research/machine pros AND power-draw con'
    );

    // Branch B: Reject & Suppress -> Rogue Machine Schism -> Pacify with real resources
    const stateB = createInitialEmergentSandboxState(2002);
    advanceAiSchismArc(stateB, { singularityFollowers: 4, neuralAiChipCount: 2 }, 5);
    advanceAiSchismArc(stateB, { singularityFollowers: 4, neuralAiChipCount: 2 }, 7);
    const rogueRes = resolveAiSchismProposal(stateB, 'reject_and_suppress', 8);
    check(
      rogueRes.ok && stateB.aiSchism.stage === 'rogue_machine_schism',
      'Rejecting proposal must trigger Rogue Machine Schism'
    );
    check(
      rogueRes.sabotagedMachineCount >= 1 && rogueRes.sabotagedMachineCount <= 2,
      'Rogue Machine Schism must sabotage 1-2 machines'
    );
    check(
      rogueRes.matriarchStandingDelta === AI_SCHISM_ROGUE_MODIFIERS.matriarchStandingDelta &&
        rogueRes.matriarchStandingDelta > 0,
      'Rejecting machine pact must grant real Matriarch standing bonus'
    );
    const rogueMods = getEmergentColonyModifiers(stateB);
    check(
      rogueMods.machineOutputMult < 1 && rogueMods.raidPressureMult > 1 && rogueMods.combatMult > 1,
      'Rogue Machine Schism must apply real machine penalty, raid pressure, and combat grit'
    );

    // Zero-freebie pacification check
    const brokeBag: EmergentResourceBag = { wood: 10, steel: 10, silver: 0, component: 1 };
    const failPacify = pacifyRogueMachineSchism(stateB, 9, brokeBag, 60);
    check(!failPacify.ok, 'Pacifying Rogue Machine Schism must fail without real Steel/Components');
    check(
      brokeBag.steel === 10 && stateB.aiSchism.stage === 'rogue_machine_schism',
      'Failed pacification must not deduct resources or clear schism'
    );

    const richBag: EmergentResourceBag = { wood: 50, steel: 100, silver: 100, component: 6 };
    const weakPacify = pacifyRogueMachineSchism(stateB, 9, richBag, 20);
    check(!weakPacify.ok, 'Pacifying Rogue Machine Schism must fail if defender strength is too low');

    const okPacify = pacifyRogueMachineSchism(stateB, 10, richBag, 60);
    check(okPacify.ok && stateB.aiSchism.stage === 'pacified', 'Pacification should succeed with real costs and defenders');
    check(
      richBag.steel === 100 - ROGUE_SCHISM_PACIFY_COST.steel &&
        richBag.component === 6 - ROGUE_SCHISM_PACIFY_COST.component,
      'Pacification must deduct exact Steel and Component costs'
    );
  }

  // ==========================================================================
  // 2. Forbidden Lab Accidental Inventions (All 6 + Zero-Freebie Costs)
  // ==========================================================================
  {
    const expectedNames = [
      'Self-Heating Moss Lantern',
      'Singing Windmill',
      'Clockwork Scarecrow',
      'Bioluminescent Frontier Ale',
      'Magnetic Ore Sifter',
      'Neural Dream-Loom',
    ];
    check(
      FORBIDDEN_INVENTION_IDS.length === 6,
      'Catalog must define exactly 6 Forbidden Lab inventions'
    );
    for (const expectedName of expectedNames) {
      const found = FORBIDDEN_INVENTION_IDS.some(
        (id) => FORBIDDEN_INVENTION_CATALOG[id].name === expectedName
      );
      check(found, `Forbidden Lab catalog must include '${expectedName}'`);
    }

    const labState = createInitialEmergentSandboxState(3003);
    // Accidental discovery unlocks blueprint only (never free build!)
    let discoveredAny = false;
    for (let day = 3; day <= 30 && !discoveredAny; day++) {
      const disc = checkForbiddenLabBreakthrough(
        labState,
        { activeResearchers: 3, labPowered: true, researchPointsAvailable: 60 },
        day
      );
      if (disc.discovered && disc.inventionId) {
        discoveredAny = true;
        check(
          labState.forbiddenLab.discoveredIds.includes(disc.inventionId) &&
            labState.forbiddenLab.built.length === 0,
          'Accidental lab discovery must unlock blueprint only without free construction'
        );
      }
    }
    check(discoveredAny, 'Active powered lab should deterministically discover at least one invention blueprint');

    // Insufficient resources rejected cleanly
    const sparseBag: EmergentResourceBag = { wood: 2, steel: 5, silver: 0, component: 0 };
    const failBuild = buildForbiddenInvention(
      labState,
      'self_heating_moss_lantern',
      sparseBag,
      10,
      12
    );
    check(!failBuild.ok, 'Building Forbidden Invention must fail when Steel/Component/Research is insufficient');
    check(sparseBag.steel === 5, 'Failed invention build must not mutate resource bag');

    // Build all 6 with real resource deduction
    const fullBag: EmergentResourceBag = { wood: 200, steel: 400, silver: 200, component: 30 };
    let totalSteelCost = 0;
    let totalCompCost = 0;
    let totalWoodCost = 0;
    let totalSilverCost = 0;

    for (const id of FORBIDDEN_INVENTION_IDS) {
      const def = FORBIDDEN_INVENTION_CATALOG[id];
      check(
        def.cost.steel > 0 && def.cost.component > 0 && def.cost.researchPoints > 0,
        `${def.name} must require positive Steel, Component, and Research costs (zero freebies)`
      );
      const res = buildForbiddenInvention(labState, id, fullBag, 120, 15);
      check(res.ok, `Building ${def.name} with sufficient resources should succeed`);
      totalSteelCost += def.cost.steel;
      totalCompCost += def.cost.component;
      totalWoodCost += def.cost.wood ?? 0;
      totalSilverCost += def.cost.silver ?? 0;
    }

    check(
      fullBag.steel === 400 - totalSteelCost &&
        fullBag.component === 30 - totalCompCost &&
        fullBag.wood === 200 - totalWoodCost &&
        fullBag.silver === 200 - totalSilverCost,
      'Building all 6 inventions must deduct exact Steel, Component, Wood, and Silver costs'
    );

    const mods = getEmergentColonyModifiers(labState);
    check(
      mods.heatingFuelMult < 1 &&
        mods.windPowerMult > 1 &&
        mods.cropYieldMult > 1 &&
        mods.miningYieldMult > 1 &&
        mods.researchMult > 1 &&
        mods.nightWorkMult > 1,
      'Active Forbidden Lab inventions must apply positive colony buffs'
    );
    check(
      mods.cleaningLoadMult > 1 &&
        mods.sleepPenalty < 0 &&
        mods.accuracyMult < 1 &&
        mods.powerDrawMult > 1 &&
        mods.restRateMult < 1 &&
        mods.aiAwakeningPressure > 0 &&
        mods.maintenanceSteelPer5Days > 0,
      'Active Forbidden Lab inventions must also apply real mechanical tradeoffs'
    );

    // Toggle off Neural Dream-Loom and verify modifier updates
    check(
      toggleForbiddenInvention(labState, 'neural_dream_loom', false, 16),
      'Toggling Neural Dream-Loom off should succeed'
    );
    const afterToggle = getEmergentColonyModifiers(labState);
    check(
      afterToggle.researchMult === 1 && afterToggle.aiAwakeningPressure === 0,
      'Mothballing Neural Dream-Loom must remove both its research bonus and AI awakening pressure'
    );
  }

  // ==========================================================================
  // 3. Exiled Nemesis Rivals (6–14 Day Return, Bionics, Scars, World Map Profile)
  // ==========================================================================
  {
    const nemState = createInitialEmergentSandboxState(5005);
    const vendettaExile = registerExiledLeader(nemState, {
      id: 'ex_kane',
      name: 'General Kane',
      formerRole: 'War Marshal',
      cause: 'civil_war_defeat',
      exileDay: 10,
      preferredArc: 'vendetta',
    });
    const redemptionExile = registerExiledLeader(nemState, {
      id: 'ex_lyra',
      name: 'Archivist Lyra',
      formerRole: 'Council Speaker',
      cause: 'coup_ousted',
      exileDay: 12,
      preferredArc: 'redemption',
    });

    const delay1 = vendettaExile.returnDay - vendettaExile.exileDay;
    const delay2 = redemptionExile.returnDay - redemptionExile.exileDay;
    check(
      delay1 >= NEMESIS_MIN_RETURN_DAYS && delay1 <= NEMESIS_MAX_RETURN_DAYS,
      `Vendetta exile return delay (${delay1}) must be within 6–14 days`
    );
    check(
      delay2 >= NEMESIS_MIN_RETURN_DAYS && delay2 <= NEMESIS_MAX_RETURN_DAYS,
      `Redemption exile return delay (${delay2}) must be within 6–14 days`
    );

    // Before returnDay -> nobody returns
    const earlyReturns = stepExiledNemeses(nemState, vendettaExile.returnDay - 1);
    check(earlyReturns.length === 0, 'Exiles must not return before their scheduled returnDay');

    // On/after returnDay -> returns with bionics, scars, Grand World Map rivalry profile
    const returnEvents = stepExiledNemeses(
      nemState,
      Math.max(vendettaExile.returnDay, redemptionExile.returnDay)
    );
    check(returnEvents.length === 2, 'Both exiles should return once their returnDay arrives');

    for (const evt of returnEvents) {
      check(
        evt.prosthetics.length >= 1 && evt.scars.length >= 1,
        `Returning nemesis ${evt.name} must have bionic prosthetics and battle scars`
      );
      check(
        Boolean(evt.rivalryProfile.factionName) &&
          Boolean(evt.rivalryProfile.homeRegionHint) &&
          evt.rivalryProfile.threatPower >= 25 &&
          evt.rivalryProfile.activeBountySilver > 0,
        `Returning nemesis ${evt.name} must carry a complete Grand World Map rivalry profile`
      );
    }

    // Vendetta nemesis refuses peaceful redemption, can be fought or paid off
    const treasury: EmergentResourceBag = { wood: 50, steel: 50, silver: 500, component: 5 };
    const badParley = resolveNemesisEncounter(
      nemState,
      'ex_kane',
      'parley_redemption',
      28,
      treasury
    );
    check(!badParley.ok, 'Vendetta nemesis must refuse peaceful redemption parley');

    const failedCombat = resolveNemesisEncounter(
      nemState,
      'ex_kane',
      'defy_in_combat',
      28,
      treasury,
      10
    );
    check(!failedCombat.ok, 'Underpowered defenders must fail to defeat vendetta nemesis');

    const wonCombat = resolveNemesisEncounter(
      nemState,
      'ex_kane',
      'defy_in_combat',
      29,
      treasury,
      120
    );
    check(
      wonCombat.ok && wonCombat.newStatus === 'defeated',
      'Strong defenders should defeat vendetta nemesis in combat'
    );

    // Redemption nemesis requires real Silver restitution (zero freebies)
    const silverBefore = treasury.silver;
    const goodParley = resolveNemesisEncounter(
      nemState,
      'ex_lyra',
      'parley_redemption',
      29,
      treasury
    );
    check(
      goodParley.ok &&
        goodParley.newStatus === 'reconciled' &&
        goodParley.silverSpent > 0 &&
        treasury.silver === silverBefore - goodParley.silverSpent,
      'Redemption reconciliation must deduct real Silver and transition to reconciled'
    );
  }

  // ==========================================================================
  // 4. Underground Black Market & Smuggler Coves (Real Silver + Matriarch Risk)
  // ==========================================================================
  {
    const bmState = createInitialEmergentSandboxState(7007);
    const refresh = refreshBlackMarketCove(bmState, 4, true);
    check(refresh.refreshed && refresh.offers.length === 4, 'Smuggler cove must offer 4 diverse contraband lots');
    const categories = new Set(refresh.offers.map((o) => o.category));
    check(
      categories.has('bionic_limb') &&
        categories.has('forbidden_knowledge_book') &&
        categories.has('neural_chip') &&
        categories.has('exotic_relic'),
      'Black Market cove must include bionic limb, forbidden knowledge book, neural chip, and exotic relic'
    );
    check(
      BLACK_MARKET_CATALOG.every((item) => item.baseSilverCost > 0 && item.matriarchPenalty < 0),
      'Every Black Market item must have positive Silver price and negative Matriarch penalty'
    );

    // Insufficient Silver rejected cleanly
    const broke: EmergentResourceBag = { wood: 0, steel: 0, silver: 25, component: 0 };
    const failBuy = purchaseBlackMarketOffer(bmState, refresh.offers[0].offerId, broke, 4);
    check(!failBuy.ok && broke.silver === 25, 'Black Market purchase must fail cleanly if Silver is insufficient');

    // Buy offers across rotations to verify real Silver deduction, duplicate block, and Matriarch discovery penalty
    const rich: EmergentResourceBag = { wood: 0, steel: 0, silver: 5000, component: 0 };
    const firstOffer = refresh.offers[0];
    const firstBuy = purchaseBlackMarketOffer(bmState, firstOffer.offerId, rich, 4);
    check(
      firstBuy.ok &&
        firstBuy.silverSpent === firstOffer.silverCost &&
        rich.silver === 5000 - firstOffer.silverCost,
      'Black Market purchase must deduct exact Silver cost'
    );
    const dupBuy = purchaseBlackMarketOffer(bmState, firstOffer.offerId, rich, 4);
    check(!dupBuy.ok, 'Purchasing the same smuggler lot twice must be rejected');

    let sawDiscovered = firstBuy.discoveredByMatriarch;
    let sawUndetected = !firstBuy.discoveredByMatriarch;
    for (let cycle = 1; cycle <= 6 && (!sawDiscovered || !sawUndetected); cycle++) {
      const day = 4 + cycle * 4;
      const rot = refreshBlackMarketCove(bmState, day, true);
      for (const offer of rot.offers) {
        const res = purchaseBlackMarketOffer(bmState, offer.offerId, rich, day);
        if (res.ok) {
          if (res.discoveredByMatriarch) {
            sawDiscovered = true;
            check(
              res.matriarchStandingDelta < 0,
              'Discovered black market deal must apply negative Matriarch standing penalty'
            );
          } else {
            sawUndetected = true;
            check(
              res.matriarchStandingDelta === 0,
              'Undetected black market deal must incur zero Matriarch standing penalty'
            );
          }
        }
      }
    }
    check(
      sawDiscovered && sawUndetected,
      'Black Market deterministic detection must produce both discovered (penalized) and undetected outcomes'
    );

    const heatBeforeDecay = bmState.blackMarket.smugglingHeat;
    stepEmergentSandbox(bmState, { day: 40, enableBlackMarket: false });
    check(
      bmState.blackMarket.smugglingHeat < heatBeforeDecay,
      'Smuggling heat must decay over quiet days'
    );
  }

  // ==========================================================================
  // 5. Save-Compact Serialization (< 4 KB) + Chronicle & AI Mind Digests
  // ==========================================================================
  {
    const heavy = createInitialEmergentSandboxState(9009);
    const bag: EmergentResourceBag = { wood: 500, steel: 1000, silver: 3000, component: 50 };

    // Saturate all 4 subsystems
    advanceAiSchismArc(heavy, { singularityFollowers: 5, neuralAiChipCount: 3 }, 5);
    advanceAiSchismArc(heavy, { singularityFollowers: 5, neuralAiChipCount: 3 }, 7);
    resolveAiSchismProposal(heavy, 'accept_cooperative_pact', 8);

    for (const id of FORBIDDEN_INVENTION_IDS) {
      buildForbiddenInvention(heavy, id, bag, 150, 9);
    }
    for (let i = 1; i <= 6; i++) {
      registerExiledLeader(heavy, {
        id: `ex_heavy_${i}`,
        name: `Commander Rival ${i}`,
        formerRole: 'Sector Governor',
        cause: i % 2 === 0 ? 'civil_war_defeat' : 'coup_ousted',
        exileDay: 5,
      });
    }
    stepEmergentSandbox(heavy, {
      day: 25,
      aiSchismTelemetry: { singularityFollowers: 5, neuralAiChipCount: 3 },
      labContext: { activeResearchers: 2, labPowered: true, researchPointsAvailable: 100 },
      enableBlackMarket: true,
    });

    const serialized = serializeEmergentSandbox(heavy);
    const byteLen = new TextEncoder().encode(serialized).length;
    check(
      byteLen <= EMERGENT_SANDBOX_SAVE_MAX_BYTES && byteLen < 4000,
      `Saturated save payload (${byteLen} bytes) must stay strictly under 4 KB (${EMERGENT_SANDBOX_SAVE_MAX_BYTES} cap)`
    );

    const restored = deserializeEmergentSandbox(serialized);
    check(
      restored.seed === heavy.seed &&
        restored.aiSchism.stage === 'neo_machine_cooperative_pact' &&
        restored.forbiddenLab.built.length === 6 &&
        restored.nemeses.length >= 3 &&
        restored.blackMarket.offers.length === 4,
      'Deserialized state must preserve AI Schism, all 6 inventions, nemeses, and black market offers'
    );

    // Corrupt save fallback safety
    const fallback = deserializeEmergentSandbox('{not-valid-json');
    check(
      fallback.version === 1 && fallback.aiSchism.stage === 'dormant',
      'Corrupt JSON input must safely fall back to clean initial state'
    );

    // Chronicle & AI Mind digest hooks
    const chronicle = buildEmergentChronicleDigest(heavy, 6);
    check(chronicle.length > 0, 'Chronicle digest should return plain-English headlines');
    const mindEntries = buildEmergentAiMindEntries(heavy, 5);
    check(
      mindEntries.length > 0 &&
        mindEntries.every(
          (e) =>
            Boolean(e.actorName) &&
            Boolean(e.situation) &&
            Boolean(e.decision) &&
            e.optionsConsidered.length >= 2
        ),
      'AI Mind digest hook must return well-formed AiThoughtEntry records'
    );
    const summary = buildEmergentSituationSummary(heavy);
    check(
      summary.includes('AI Schism:') &&
        summary.includes('Forbidden Lab:') &&
        summary.includes('Exiled Nemeses:') &&
        summary.includes('Black Market:'),
      'Situation summary must cover all four emergent sandbox pillars in plain English'
    );
  }

  const passed = failures.length === 0;
  return {
    passed,
    assertions,
    summary: passed
      ? `Wave 32 Emergent Sandbox Events passed (${assertions} assertions)`
      : `Wave 32 Emergent Sandbox Events failed (${failures.length}/${assertions}):\n${failures.join('\n')}`,
  };
}
