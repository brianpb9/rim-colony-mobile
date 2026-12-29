import fs from 'node:fs';
import path from 'node:path';
import {
  BLOC_KIND_LABELS,
  COUNTER_COALITION_BLOC_ID,
  COUNTER_COALITION_MIN_RELATION,
  CRUSADE_ULTIMATUM_WINDOW_DAYS,
  DIPLOMATIC_STANCES,
  DIPLOMATIC_STANCE_LABELS,
  GEOPOLITICS_RESOURCE_KEYS,
  MAX_EMPIRE_MILITARY,
  MAX_EMPIRE_RELATION,
  MAX_EMPIRE_TERRITORY,
  MIN_EMPIRE_MILITARY,
  MIN_EMPIRE_RELATION,
  MIN_EMPIRE_TERRITORY,
  RIVAL_EMPIRE_CATALOG,
  RIVAL_EMPIRE_IDS,
  RIVAL_ETHOS_IDS,
  RIVAL_ETHOS_LABELS,
  RIVAL_GEOPOLITICS_MAX_SAVE_BYTES,
  buildRivalGeopoliticsAiMindDigest,
  computeCounterCoalitionCost,
  computeCounterMissionaryCost,
  computeCrusadeRaidProfile,
  computeIdeoligionAffinity,
  computePeaceSummitCost,
  convenePeaceSummit,
  createGeopoliticsSupplyPool,
  createRivalGeopoliticsState,
  deserializeRivalGeopolitics,
  dispatchCounterMissionary,
  forgeCounterCoalition,
  formatPlainIdeoligionLabel,
  formatRivalGeopoliticsChronicleDigest,
  getRivalGeopoliticsSaveBytes,
  getRivalGeopoliticsSummary,
  hashSeed32,
  mulberry32,
  recordCrusadeRaidOutcome,
  resolveCrusadeUltimatum,
  serializeRivalGeopolitics,
  stepRivalGeopoliticsDaily,
  type GeopoliticsSupplyPool,
  type RivalEmpireId,
  type RivalGeopoliticsState,
} from '../src/game/systems/rivalGeopolitics';

const SNAKE_CASE_REGEX = /\b[a-z][a-z0-9]*_[a-z0-9_]+\b/;

function makeRichSupplies(): Required<Pick<GeopoliticsSupplyPool, 'silver' | 'meal' | 'steel' | 'books'>> &
  GeopoliticsSupplyPool {
  return createGeopoliticsSupplyPool({
    silver: 12000,
    meal: 1500,
    steel: 4000,
    books: 80,
  });
}

function poolSnapshot(pool: Readonly<GeopoliticsSupplyPool>): string {
  return JSON.stringify(GEOPOLITICS_RESOURCE_KEYS.map((k) => [k, Math.floor(pool[k] ?? 0)]));
}

function assertNoSnakeCase(
  strings: readonly (string | null | undefined)[],
  check: (cond: boolean, label: string) => void,
  contextLabel: string
): void {
  const offenders: string[] = [];
  for (const s of strings) {
    if (typeof s === 'string' && SNAKE_CASE_REGEX.test(s)) {
      offenders.push(s);
    }
  }
  check(
    offenders.length === 0,
    `${contextLabel} contains zero raw snake_case leaks${offenders.length ? ` (found: ${offenders[0]})` : ''}`
  );
}

export function runWave52RivalGeopoliticsTests(): {
  passed: boolean;
  assertions: number;
  summary: string;
} {
  let assertions = 0;
  const failures: string[] = [];

  const check = (cond: boolean, label: string): void => {
    assertions += 1;
    if (!cond) {
      failures.push(`FAIL: ${label}`);
    }
  };

  const originalMathRandom = Math.random;
  Math.random = () => {
    throw new Error('Non-seeded RNG call detected during Wave 52 Rival Geopolitics tests!');
  };

  try {
    // =========================================================================
    // 1. 5 Living Rival Empires, Ethoses, Bounds & Plain-English Catalog
    // =========================================================================
    check(RIVAL_EMPIRE_IDS.length === 5, 'Exactly 5 distinct living Rival Empires are defined');
    check(RIVAL_ETHOS_IDS.length === 5, 'Exactly 5 distinct Ideoligion ethoses are defined');
    check(
      DIPLOMATIC_STANCES.length === 6 &&
        DIPLOMATIC_STANCES.includes('allied') &&
        DIPLOMATIC_STANCES.includes('trade_pact') &&
        DIPLOMATIC_STANCES.includes('neutral') &&
        DIPLOMATIC_STANCES.includes('tense') &&
        DIPLOMATIC_STANCES.includes('hostile') &&
        DIPLOMATIC_STANCES.includes('crusade'),
      'All 6 required diplomatic stances are defined'
    );

    const expectedRoster: ReadonlyArray<[RivalEmpireId, string, string]> = [
      ['iron_crown_dominion', 'Iron Crown Dominion', 'iron_martial'],
      ['solstice_synod', 'Solstice Synod', 'solstice_orthodox'],
      ['ashen_freehold', 'Ashen Freehold', 'free_mercantile'],
      ['emerald_covenant', 'Emerald Covenant', 'verdant_harmony'],
      ['cyber_archon_cult', 'Cyber-Archon Cult', 'cyber_singularity'],
    ];

    const initState = createRivalGeopoliticsState(5201, 1);
    check(initState.empires.length === 5, 'Initial geopolitics state instantiates all 5 rival empires');

    for (const [id, expectedName, expectedEthos] of expectedRoster) {
      const profile = RIVAL_EMPIRE_CATALOG[id];
      const emp = initState.empires.find((e) => e.id === id);
      check(
        Boolean(profile && emp && emp.name === expectedName && emp.ethos === expectedEthos),
        `${expectedName} matches exact ethos (${expectedEthos}) and profile metadata`
      );
      check(
        Boolean(
          emp &&
            emp.territoryCount >= MIN_EMPIRE_TERRITORY &&
            emp.territoryCount <= MAX_EMPIRE_TERRITORY &&
            emp.militaryStrength >= MIN_EMPIRE_MILITARY &&
            emp.militaryStrength <= MAX_EMPIRE_MILITARY &&
            emp.relation >= MIN_EMPIRE_RELATION &&
            emp.relation <= MAX_EMPIRE_RELATION &&
            DIPLOMATIC_STANCES.includes(emp.stance) &&
            emp.coalitionId === null
        ),
        `${expectedName} starts within exact territory (1..8), military (20..100), relation (-100..+100), and stance bounds`
      );
    }

    assertNoSnakeCase(
      [
        ...Object.values(RIVAL_ETHOS_LABELS),
        ...Object.values(DIPLOMATIC_STANCE_LABELS),
        ...Object.values(BLOC_KIND_LABELS),
        ...RIVAL_EMPIRE_IDS.flatMap((id) => [
          RIVAL_EMPIRE_CATALOG[id].name,
          RIVAL_EMPIRE_CATALOG[id].ethosLabel,
          RIVAL_EMPIRE_CATALOG[id].capitalName,
          RIVAL_EMPIRE_CATALOG[id].leaderTitle,
          RIVAL_EMPIRE_CATALOG[id].summary,
        ]),
        formatPlainIdeoligionLabel('church_of_singularity'),
        formatPlainIdeoligionLabel('wilderness_pact'),
        formatPlainIdeoligionLabel('custom_frontier_creed'),
      ],
      check,
      'Catalog labels and ideoligion formatter'
    );

    check(
      computeIdeoligionAffinity('solstice_orthodox', 'church_of_dawn') === 2 &&
        computeIdeoligionAffinity('solstice_orthodox', 'church_of_singularity') === -2 &&
        computeIdeoligionAffinity('cyber_singularity', 'archon_logic_creed') === 2 &&
        computeIdeoligionAffinity('verdant_harmony', 'wilderness_pact') === 2 &&
        computeIdeoligionAffinity('iron_martial', 'iron_vanguard') === 2,
      'Ideoligion affinity matrix accurately pairs traditional, naturalist, martial, and singularity creeds'
    );

    // Seeded PRNG sanity
    const rngA = mulberry32(hashSeed32(5201, 10, 'sample'));
    const rngB = mulberry32(hashSeed32(5201, 10, 'sample'));
    check(
      rngA() === rngB() && rngA() === rngB(),
      'mulberry32 + hashSeed32 produces deterministic repeatable sequences'
    );

    // =========================================================================
    // 2. Autonomous Daily Simulation: Expansion, Skirmishes, Blocs, Missionaries, Ultimatums
    // =========================================================================
    const world = createRivalGeopoliticsState(5211, 1);

    // Day 1 idempotency check
    const day1First = stepRivalGeopoliticsDaily(world, {
      day: 1,
      colonyPop: 6,
      colonyWealth: 1200,
      colonyIdeoligion: 'church_of_dawn',
      daughterColonies: 0,
      alienBlueprints: 0,
    });
    const afterDay1Json = serializeRivalGeopolitics(world);
    const day1Duplicate = stepRivalGeopoliticsDaily(world, {
      day: 1,
      colonyPop: 6,
      colonyWealth: 1200,
      colonyIdeoligion: 'church_of_dawn',
      daughterColonies: 0,
      alienBlueprints: 0,
    });
    check(
      !day1First.skipped &&
        day1Duplicate.skipped &&
        serializeRivalGeopolitics(world) === afterDay1Json,
      'stepRivalGeopoliticsDaily is strictly idempotent on duplicate same-day ticks'
    );

    let sawExpansion = false;
    let sawSkirmish = false;
    let sawTradeBloc = false;
    let sawAntiColonyCoalition = false;
    let sawMissionary = false;
    let sawUltimatum = false;
    let sawUltimatum3DayWindow = false;
    let sawExpiredUltimatumRaid = false;

    for (let d = 2; d <= 36; d += 1) {
      const growing = d >= 8;
      const alienAscended = d >= 14;
      const res = stepRivalGeopoliticsDaily(world, {
        day: d,
        colonyPop: growing ? 16 : 7,
        colonyWealth: growing ? 6200 : 1800,
        colonyIdeoligion: alienAscended ? 'church_of_singularity' : 'church_of_dawn',
        daughterColonies: growing ? 2 : 0,
        alienBlueprints: alienAscended ? 4 : 0,
      });

      for (const ev of res.events) {
        if (ev.kind === 'expansion') sawExpansion = true;
        if (ev.kind === 'skirmish') sawSkirmish = true;
      }
      if (world.blocs.some((b) => b.kind === 'trade_bloc')) sawTradeBloc = true;
      if (world.blocs.some((b) => b.kind === 'anti_colony_coalition')) sawAntiColonyCoalition = true;
      if (res.newMissionaries.length > 0) sawMissionary = true;
      if (res.newUltimatums.length > 0) {
        sawUltimatum = true;
        for (const u of res.newUltimatums) {
          if (u.deadlineDay - u.issuedDay === CRUSADE_ULTIMATUM_WINDOW_DAYS) {
            sawUltimatum3DayWindow = true;
          }
        }
      }
      if (res.triggeredRaids.length > 0) {
        sawExpiredUltimatumRaid = true;
        for (const r of res.triggeredRaids) {
          check(
            r.raidStrength >= 55 && r.raiderForceMultiplier >= 1.15,
            `Expired ultimatum raid from ${r.empireName} launches at full un-nerfed strength (${r.raidStrength}, x${r.raiderForceMultiplier})`
          );
        }
      }

      // Bounds check every simulated day across all 5 empires
      for (const emp of world.empires) {
        if (
          emp.territoryCount < MIN_EMPIRE_TERRITORY ||
          emp.territoryCount > MAX_EMPIRE_TERRITORY ||
          emp.militaryStrength < MIN_EMPIRE_MILITARY ||
          emp.militaryStrength > MAX_EMPIRE_MILITARY ||
          emp.relation < MIN_EMPIRE_RELATION ||
          emp.relation > MAX_EMPIRE_RELATION
        ) {
          check(false, `Empire ${emp.name} breached numeric bounds on Day ${d}`);
        }
      }
    }

    check(sawExpansion, 'Autonomous daily simulation produces rival territorial expansion');
    check(sawSkirmish, 'Autonomous daily simulation produces inter-rival border skirmishes');
    check(sawTradeBloc, 'Peaceful/neutral rival empires autonomously form a Trade Bloc');
    check(
      sawAntiColonyCoalition,
      'Hostile/wary rivals autonomously form an Anti-Colony Coalition when colony expands & decodes alien blueprints'
    );
    check(sawMissionary, 'Rival empires autonomously dispatch Ideoligion Missionaries');
    check(
      sawUltimatum && sawUltimatum3DayWindow,
      'Hostile rivals autonomously issue Crusade Ultimatums with exact 3-day deadlines'
    );
    check(
      sawExpiredUltimatumRaid,
      'Ignoring a Crusade Ultimatum past its 3-day deadline triggers an un-nerfed full-strength Crusade Raid alert'
    );

    // Verify bloc <-> empire coalitionId referential integrity
    const blocIds = new Set(world.blocs.map((b) => b.id));
    let coalitionIntegrityOk = true;
    for (const emp of world.empires) {
      if (emp.coalitionId !== null) {
        if (!blocIds.has(emp.coalitionId)) coalitionIntegrityOk = false;
        const bloc = world.blocs.find((b) => b.id === emp.coalitionId);
        if (!bloc || !bloc.memberIds.includes(emp.id)) coalitionIntegrityOk = false;
      }
    }
    check(coalitionIntegrityOk, 'Every empire coalitionId matches an active GeopoliticalBloc member list');

    // =========================================================================
    // 3. Paid Zero-Freebie Peace Summits + Shortfall & Marching-Raid Guards
    // =========================================================================
    const summitState = createRivalGeopoliticsState(5220, 10);
    // Drive Iron Crown Dominion hostile with an active Crusade Ultimatum
    const ironEmp = summitState.empires.find((e) => e.id === 'iron_crown_dominion')!;
    const cyberEmp = summitState.empires.find((e) => e.id === 'cyber_archon_cult')!;
    ironEmp.relation = -58;
    cyberEmp.relation = -52;

    let summitUltId = '';
    let summitDay = 10;
    for (let d = 10; d <= 24 && !summitUltId; d += 1) {
      const r = stepRivalGeopoliticsDaily(summitState, {
        day: d,
        colonyPop: 18,
        colonyWealth: 7500,
        colonyIdeoligion: 'church_of_dawn',
        daughterColonies: 2,
        alienBlueprints: 4,
      });
      if (r.newUltimatums.length > 0) {
        summitUltId = r.newUltimatums[0].id;
        summitDay = d;
      }
    }
    check(Boolean(summitUltId), 'Setup generated an active Crusade Ultimatum for Peace Summit verification');

    const ultTarget = summitState.activeUltimatums.find((u) => u.id === summitUltId)!;
    const summitCost = computePeaceSummitCost(summitState, ultTarget.empireId);
    check(
      (summitCost.silver ?? 0) > 0 && (summitCost.meal ?? 0) > 0,
      'Peace Summit requires real positive Silver and Meals hosting cost'
    );

    // Shortfall test: Silver short
    const shortSilverPool = createGeopoliticsSupplyPool({
      silver: (summitCost.silver ?? 100) - 1,
      meal: 500,
      steel: 500,
      books: 10,
    });
    const beforeShortSilver = serializeRivalGeopolitics(summitState);
    const shortSilverSnap = poolSnapshot(shortSilverPool);
    const shortSilverRes = convenePeaceSummit(summitState, ultTarget.empireId, shortSilverPool, summitDay);
    check(
      !shortSilverRes.ok &&
        shortSilverRes.code === 'insufficient_supplies' &&
        shortSilverRes.shortfalls.some((s) => s.resource === 'silver' && s.missing === 1) &&
        poolSnapshot(shortSilverPool) === shortSilverSnap &&
        serializeRivalGeopolitics(summitState) === beforeShortSilver,
      'Peace Summit rejects Silver shortfall atomically with 0 supply deduction and 0 state mutation'
    );

    // Shortfall test: Meals short
    const shortMealPool = createGeopoliticsSupplyPool({
      silver: 5000,
      meal: (summitCost.meal ?? 20) - 1,
      steel: 500,
      books: 10,
    });
    const shortMealSnap = poolSnapshot(shortMealPool);
    const shortMealRes = convenePeaceSummit(summitState, ultTarget.empireId, shortMealPool, summitDay);
    check(
      !shortMealRes.ok &&
        shortMealRes.code === 'insufficient_supplies' &&
        shortMealRes.shortfalls.some((s) => s.resource === 'meal' && s.missing === 1) &&
        poolSnapshot(shortMealPool) === shortMealSnap,
      'Peace Summit rejects Meals shortfall atomically with 0 supply deduction'
    );

    // Paid Peace Summit resolves Crusade Ultimatum and lifts stance to neutral/trade_pact
    const summitPool = makeRichSupplies();
    const silverBeforeSummit = summitPool.silver;
    const mealBeforeSummit = summitPool.meal;
    const summitRes = convenePeaceSummit(summitState, ultTarget.empireId, summitPool, summitDay);
    const empAfterSummit = summitState.empires.find((e) => e.id === ultTarget.empireId)!;
    check(
      summitRes.ok &&
        summitPool.silver === silverBeforeSummit - (summitCost.silver ?? 0) &&
        summitPool.meal === mealBeforeSummit - (summitCost.meal ?? 0) &&
        !summitState.activeUltimatums.some((u) => u.id === summitUltId) &&
        (empAfterSummit.stance === 'neutral' || empAfterSummit.stance === 'trade_pact') &&
        Boolean(summitRes.chronicleEntry && summitRes.aiMindEntry),
      'Paid Peace Summit deducts exact Silver + Meals, resolves Crusade Ultimatum, lifts stance to neutral/trade_pact, and logs Chronicle & AI Mind'
    );
    assertNoSnakeCase([summitRes.reason, summitRes.chronicleEntry, summitRes.aiMindEntry], check, 'Peace Summit logs');

    // Immediate repeat Peace Summit blocked by cooldown (zero supply charge)
    const cooldownSnap = poolSnapshot(summitPool);
    const cooldownRes = convenePeaceSummit(summitState, ultTarget.empireId, summitPool, summitDay + 1);
    check(
      !cooldownRes.ok &&
        cooldownRes.code === 'summit_cooldown' &&
        poolSnapshot(summitPool) === cooldownSnap,
      'Peace Summit enforces anti-spam cooldown with zero supply deduction'
    );

    // Hostile empire without ultimatum lifted to neutral/trade_pact via Peace Summit
    const otherHostile = summitState.empires.find(
      (e) => e.id !== ultTarget.empireId && e.id === 'cyber_archon_cult'
    )!;
    otherHostile.relation = -55;
    otherHostile.stance = 'hostile';
    otherHostile.lastSummitDay = 0;
    const hostileCost = computePeaceSummitCost(summitState, otherHostile.id);
    const silBefore2 = summitPool.silver;
    const mealBefore2 = summitPool.meal;
    const hostileSummit = convenePeaceSummit(summitState, otherHostile.id, summitPool, summitDay + 1);
    const hostileAfter = summitState.empires.find((e) => e.id === otherHostile.id)!;
    check(
      hostileSummit.ok &&
        summitPool.silver === silBefore2 - (hostileCost.silver ?? 0) &&
        summitPool.meal === mealBefore2 - (hostileCost.meal ?? 0) &&
        (hostileSummit.newStance === 'neutral' || hostileSummit.newStance === 'trade_pact') &&
        hostileAfter.stance === hostileSummit.newStance &&
        hostileAfter.relation >= 0,
      'Peace Summit lifts hostile empire into neutral or trade_pact with exact Silver + Meals cost'
    );

    // =========================================================================
    // 4. Paid Counter-Missionaries: Counter-Debate vs Tolerate/Integrate
    // =========================================================================
    const misState = createRivalGeopoliticsState(5230, 1);
    const misPool = makeRichSupplies();

    // Reject cleanly when no active missionary wave exists
    const noMisSnap = poolSnapshot(misPool);
    const noMisRes = dispatchCounterMissionary(misState, 'solstice_synod', misPool, 2);
    check(
      !noMisRes.ok && noMisRes.code === 'no_active_missionary' && poolSnapshot(misPool) === noMisSnap,
      'dispatchCounterMissionary rejects with 0 supply deduction when no missionary wave is active'
    );

    // Step until at least 2 missionary waves have arrived across days
    let firstWaveEmpire: RivalEmpireId | null = null;
    let firstWaveDay = 1;
    for (let d = 2; d <= 20 && !firstWaveEmpire; d += 1) {
      const r = stepRivalGeopoliticsDaily(misState, {
        day: d,
        colonyPop: 10,
        colonyWealth: 3000,
        colonyIdeoligion: 'church_of_singularity',
        daughterColonies: 0,
        alienBlueprints: 2,
      });
      if (r.newMissionaries.length > 0) {
        firstWaveEmpire = r.newMissionaries[0].empireId;
        firstWaveDay = d;
      }
    }
    check(firstWaveEmpire !== null, 'Missionary wave arrived autonomously during ideological clash');

    if (firstWaveEmpire) {
      const misCost = computeCounterMissionaryCost(misState, firstWaveEmpire);
      check(
        (misCost.silver ?? 0) > 0 && (misCost.books ?? 0) > 0,
        'Counter-missionary effort requires real positive Silver and Knowledge Books'
      );

      // Books shortfall rejected atomically
      const noBooksPool = createGeopoliticsSupplyPool({ silver: 2000, meal: 200, steel: 200, books: 0 });
      const noBooksSnap = poolSnapshot(noBooksPool);
      const shortBookRes = dispatchCounterMissionary(
        misState,
        firstWaveEmpire,
        noBooksPool,
        firstWaveDay,
        'counter_debate'
      );
      check(
        !shortBookRes.ok &&
          shortBookRes.code === 'insufficient_supplies' &&
          shortBookRes.shortfalls.some((s) => s.resource === 'books') &&
          poolSnapshot(noBooksPool) === noBooksSnap &&
          misState.activeMissionaries.some((m) => m.empireId === firstWaveEmpire),
        'dispatchCounterMissionary rejects Books shortfall atomically with 0 mutation'
      );

      // Counter-debate path resolves wave cleanly with positive faith & mood
      const silBefore = misPool.silver;
      const booksBefore = misPool.books;
      const debateRes = dispatchCounterMissionary(
        misState,
        firstWaveEmpire,
        misPool,
        firstWaveDay,
        'counter_debate'
      );
      check(
        debateRes.ok &&
          misPool.silver === silBefore - (misCost.silver ?? 0) &&
          misPool.books === booksBefore - (misCost.books ?? 0) &&
          !misState.activeMissionaries.some((m) => m.empireId === firstWaveEmpire) &&
          debateRes.faithDelta > 0 &&
          debateRes.moodDelta > 0,
        'Philosophical counter-debate deducts Silver + Books, resolves missionary wave, and strengthens colony faith & morale'
      );
      assertNoSnakeCase([debateRes.reason, debateRes.chronicleEntry, debateRes.aiMindEntry], check, 'Counter-debate logs');
    }

    // Wait for a second missionary wave to test tolerate_integrate path
    let secondWaveEmpire: RivalEmpireId | null = null;
    let secondWaveDay = firstWaveDay + 1;
    for (let d = firstWaveDay + 1; d <= 32 && !secondWaveEmpire; d += 1) {
      const r = stepRivalGeopoliticsDaily(misState, {
        day: d,
        colonyPop: 11,
        colonyWealth: 3200,
        colonyIdeoligion: 'church_of_singularity',
        daughterColonies: 0,
        alienBlueprints: 2,
      });
      if (r.newMissionaries.length > 0) {
        secondWaveEmpire = r.newMissionaries[0].empireId;
        secondWaveDay = d;
      }
    }
    check(secondWaveEmpire !== null, 'Second missionary wave arrived for tolerate/integrate test');
    if (secondWaveEmpire) {
      const senderBefore = misState.empires.find((e) => e.id === secondWaveEmpire)!.relation;
      const cost2 = computeCounterMissionaryCost(misState, secondWaveEmpire);
      const silBefore = misPool.silver;
      const booksBefore = misPool.books;
      const tolRes = dispatchCounterMissionary(
        misState,
        secondWaveEmpire,
        misPool,
        secondWaveDay,
        'tolerate_integrate'
      );
      const senderAfter = misState.empires.find((e) => e.id === secondWaveEmpire)!.relation;
      check(
        tolRes.ok &&
          misPool.silver === silBefore - (cost2.silver ?? 0) &&
          misPool.books === booksBefore - (cost2.books ?? 0) &&
          senderAfter > senderBefore &&
          tolRes.moodDelta > 0 &&
          tolRes.faithDelta < 0,
        'Tolerate/integrate path deducts Silver + Books, warms rival relations, boosts morale, and reflects honest orthodoxy drift'
      );
      assertNoSnakeCase([tolRes.reason, tolRes.chronicleEntry, tolRes.aiMindEntry], check, 'Tolerate/integrate logs');
    }

    // =========================================================================
    // 5. Paid Counter-Coalition Pact + Threat Reduction + Zero Enemy Nerfs
    // =========================================================================
    const coalState = createRivalGeopoliticsState(5240, 10);
    const coalPool = makeRichSupplies();

    // Form an active Anti-Colony Coalition first
    coalState.empires.find((e) => e.id === 'iron_crown_dominion')!.relation = -48;
    coalState.empires.find((e) => e.id === 'cyber_archon_cult')!.relation = -44;
    let antiDay = 10;
    for (let d = 10; d <= 22; d += 1) {
      stepRivalGeopoliticsDaily(coalState, {
        day: d,
        colonyPop: 18,
        colonyWealth: 7000,
        colonyIdeoligion: 'church_of_dawn',
        daughterColonies: 2,
        alienBlueprints: 3,
      });
      if (coalState.blocs.some((b) => b.kind === 'anti_colony_coalition')) {
        antiDay = d;
        break;
      }
    }
    check(
      coalState.blocs.some((b) => b.kind === 'anti_colony_coalition') && coalState.coalitionThreat > 0,
      'Anti-Colony Coalition formed with measurable positive coalitionThreat'
    );

    // Low-relation empire (< 20) strictly rejected with 0 supply deduction
    const lowRelEmp = coalState.empires.find((e) => e.id === 'iron_crown_dominion')!;
    const lowRelSnap = poolSnapshot(coalPool);
    const lowRelRes = forgeCounterCoalition(coalState, lowRelEmp.id, coalPool, antiDay);
    check(
      !lowRelRes.ok &&
        (lowRelRes.code === 'relation_too_low' || lowRelRes.code === 'empire_at_crusade') &&
        poolSnapshot(coalPool) === lowRelSnap,
      'forgeCounterCoalition strictly rejects hostile/low-relation empires (< 20) with 0 supply deduction'
    );

    // Ensure Emerald Covenant at relation 19 is rejected, then at 20 succeeds
    const emeraldEmp = coalState.empires.find((e) => e.id === 'emerald_covenant')!;
    emeraldEmp.relation = COUNTER_COALITION_MIN_RELATION - 1;
    const borderLowRes = forgeCounterCoalition(coalState, emeraldEmp.id, coalPool, antiDay);
    check(
      !borderLowRes.ok &&
        borderLowRes.code === 'relation_too_low' &&
        poolSnapshot(coalPool) === lowRelSnap,
      'forgeCounterCoalition enforces exact relation >= 20 threshold (relation 19 rejected)'
    );

    // Test Silver + Steel shortfall rejection on Ashen Freehold (relation >= 20)
    const ashenEmp = coalState.empires.find((e) => e.id === 'ashen_freehold')!;
    ashenEmp.relation = Math.max(ashenEmp.relation, 24);
    const ccCost = computeCounterCoalitionCost(ashenEmp);
    check(
      (ccCost.silver ?? 0) > 0 && (ccCost.steel ?? 0) > 0,
      'forgeCounterCoalition requires real positive Silver and Steel commitment'
    );

    const shortSteelPool = createGeopoliticsSupplyPool({
      silver: 4000,
      steel: (ccCost.steel ?? 50) - 1,
      meal: 200,
      books: 10,
    });
    const shortSteelSnap = poolSnapshot(shortSteelPool);
    const shortSteelRes = forgeCounterCoalition(coalState, ashenEmp.id, shortSteelPool, antiDay);
    check(
      !shortSteelRes.ok &&
        shortSteelRes.code === 'insufficient_supplies' &&
        shortSteelRes.shortfalls.some((s) => s.resource === 'steel' && s.missing === 1) &&
        poolSnapshot(shortSteelPool) === shortSteelSnap,
      'forgeCounterCoalition rejects Steel shortfall atomically with 0 supply deduction'
    );

    // Record exact Iron Crown raid profile BEFORE Counter-Coalition (ZERO enemy nerfs check!)
    const raidProfileBeforePact = computeCrusadeRaidProfile(coalState, 'iron_crown_dominion');
    const threatBeforePact = coalState.coalitionThreat;
    const silBeforeCc = coalPool.silver;
    const steelBeforeCc = coalPool.steel;

    const ccRes = forgeCounterCoalition(coalState, ashenEmp.id, coalPool, antiDay);
    const raidProfileAfterPact = computeCrusadeRaidProfile(coalState, 'iron_crown_dominion');
    check(
      ccRes.ok &&
        coalPool.silver === silBeforeCc - (ccCost.silver ?? 0) &&
        coalPool.steel === steelBeforeCc - (ccCost.steel ?? 0) &&
        ashenEmp.coalitionId === COUNTER_COALITION_BLOC_ID &&
        ashenEmp.stance === 'allied' &&
        coalState.counterCoalitionDeterrence > 0 &&
        coalState.coalitionThreat < threatBeforePact,
      'forgeCounterCoalition deducts exact Silver + Steel, brings Ashen Freehold into Counter-Coalition Pact, and lowers coalitionThreat'
    );
    check(
      raidProfileAfterPact.raidStrength === raidProfileBeforePact.raidStrength &&
        raidProfileAfterPact.raiderForceMultiplier === raidProfileBeforePact.raiderForceMultiplier &&
        raidProfileAfterPact.raiderForceMultiplier >= 1.15,
      'ZERO ENEMY NERFS: Counter-Coalition Pact lowers coalitionThreat and deters crusades without ever nerfing Crusade raid strength or force multiplier'
    );
    assertNoSnakeCase([ccRes.reason, ccRes.chronicleEntry, ccRes.aiMindEntry], check, 'Counter-Coalition logs');

    // Duplicate Counter-Coalition forging rejected cleanly with 0 cost
    const dupCcSnap = poolSnapshot(coalPool);
    const dupCcRes = forgeCounterCoalition(coalState, ashenEmp.id, coalPool, antiDay);
    check(
      !dupCcRes.ok &&
        dupCcRes.code === 'already_in_counter_coalition' &&
        poolSnapshot(coalPool) === dupCcSnap,
      'forgeCounterCoalition rejects already-allied partner with 0 supply deduction'
    );

    // Empirical deterrence test across multiple seeds: 2 Counter-Coalition partners deter crusades vs 0 partners
    let ultimatumsAlone = 0;
    let ultimatumsWithPact = 0;
    for (let s = 6100; s < 6120; s += 1) {
      const alone = createRivalGeopoliticsState(s, 10);
      const allied = createRivalGeopoliticsState(s, 10);
      alone.empires.find((e) => e.id === 'iron_crown_dominion')!.relation = -60;
      allied.empires.find((e) => e.id === 'iron_crown_dominion')!.relation = -60;
      allied.empires.find((e) => e.id === 'ashen_freehold')!.relation = 35;
      allied.empires.find((e) => e.id === 'emerald_covenant')!.relation = 35;
      const pAllied = makeRichSupplies();
      forgeCounterCoalition(allied, 'ashen_freehold', pAllied, 10);
      forgeCounterCoalition(allied, 'emerald_covenant', pAllied, 10);

      for (let d = 10; d <= 18; d += 1) {
        const rA = stepRivalGeopoliticsDaily(alone, {
          day: d,
          colonyPop: 14,
          colonyWealth: 5000,
          colonyIdeoligion: 'church_of_dawn',
          daughterColonies: 1,
          alienBlueprints: 2,
        });
        const rB = stepRivalGeopoliticsDaily(allied, {
          day: d,
          colonyPop: 14,
          colonyWealth: 5000,
          colonyIdeoligion: 'church_of_dawn',
          daughterColonies: 1,
          alienBlueprints: 2,
        });
        ultimatumsAlone += rA.newUltimatums.length;
        ultimatumsWithPact += rB.newUltimatums.length;
      }
    }
    check(
      ultimatumsWithPact < ultimatumsAlone,
      `Counter-Coalition Pact measurably deters Crusade Ultimatums across 20 seeds (${ultimatumsWithPact} vs ${ultimatumsAlone})`
    );

    // =========================================================================
    // 6. Crusade Ultimatum Resolution: All 3 Paths + Raid Survival Valor Prestige
    // =========================================================================
    const spawnUltimatumScenario = (seed: number): { state: RivalGeopoliticsState; ultId: string; day: number } => {
      const st = createRivalGeopoliticsState(seed, 12);
      st.empires.find((e) => e.id === 'iron_crown_dominion')!.relation = -65;
      for (let d = 12; d <= 26; d += 1) {
        const r = stepRivalGeopoliticsDaily(st, {
          day: d,
          colonyPop: 16,
          colonyWealth: 6500,
          colonyIdeoligion: 'church_of_dawn',
          daughterColonies: 2,
          alienBlueprints: 3,
        });
        if (r.newUltimatums.length > 0) {
          return { state: st, ultId: r.newUltimatums[0].id, day: d };
        }
      }
      return { state: st, ultId: '', day: 26 };
    };

    // 6A. Path 1: pay_tribute
    const scenPay = spawnUltimatumScenario(5251);
    check(Boolean(scenPay.ultId), 'Ultimatum generated cleanly for pay_tribute test');
    const payUlt = scenPay.state.activeUltimatums.find((u) => u.id === scenPay.ultId)!;
    const payEmpireBefore = scenPay.state.empires.find((e) => e.id === payUlt.empireId)!;
    const payMilBefore = payEmpireBefore.militaryStrength;

    // Shortfall guard on tribute
    const brokePool = createGeopoliticsSupplyPool({ silver: 10, meal: 1, steel: 1, books: 0 });
    const brokeSnap = poolSnapshot(brokePool);
    const payShortRes = resolveCrusadeUltimatum(scenPay.state, scenPay.ultId, 'pay_tribute', brokePool, scenPay.day);
    check(
      !payShortRes.ok &&
        payShortRes.code === 'insufficient_supplies' &&
        poolSnapshot(brokePool) === brokeSnap &&
        scenPay.state.activeUltimatums.some((u) => u.id === scenPay.ultId),
      'pay_tribute rejects insufficient supplies atomically with 0 mutation'
    );

    const payPool = makeRichSupplies();
    const paySilBefore = payPool.silver;
    const paySteelBefore = payPool.steel;
    const payMealBefore = payPool.meal;
    const payRes = resolveCrusadeUltimatum(scenPay.state, scenPay.ultId, 'pay_tribute', payPool, scenPay.day);
    check(
      payRes.ok &&
        payPool.silver === paySilBefore - (payUlt.tributeCost.silver ?? 0) &&
        payPool.steel === paySteelBefore - (payUlt.tributeCost.steel ?? 0) &&
        payPool.meal === payMealBefore - (payUlt.tributeCost.meal ?? 0) &&
        !scenPay.state.activeUltimatums.some((u) => u.id === scenPay.ultId) &&
        scenPay.state.activeRaidAlerts.length === 0 &&
        payRes.raidTriggered === null &&
        payRes.moodDelta < 0 &&
        payEmpireBefore.militaryStrength >= payMilBefore &&
        scenPay.state.totalTributesPaid === 1,
      'pay_tribute deducts exact tribute supplies, averts Crusade Raid with truce, and reflects honest morale/rival strength consequences'
    );
    assertNoSnakeCase([payRes.reason, payRes.chronicleEntry, payRes.aiMindEntry], check, 'pay_tribute logs');

    // 6B. Path 2: summit_parley
    const scenParley = spawnUltimatumScenario(5252);
    check(Boolean(scenParley.ultId), 'Ultimatum generated cleanly for summit_parley test');
    const parleyUlt = scenParley.state.activeUltimatums.find((u) => u.id === scenParley.ultId)!;
    const parleyPool = makeRichSupplies();
    const parleySilBefore = parleyPool.silver;
    const parleyMealBefore = parleyPool.meal;
    const parleyRes = resolveCrusadeUltimatum(
      scenParley.state,
      scenParley.ultId,
      'summit_parley',
      parleyPool,
      scenParley.day
    );
    const parleyEmpAfter = scenParley.state.empires.find((e) => e.id === parleyUlt.empireId)!;
    check(
      parleyRes.ok &&
        parleyPool.silver === parleySilBefore - (parleyUlt.summitCost.silver ?? 0) &&
        parleyPool.meal === parleyMealBefore - (parleyUlt.summitCost.meal ?? 0) &&
        !scenParley.state.activeUltimatums.some((u) => u.id === scenParley.ultId) &&
        scenParley.state.activeRaidAlerts.length === 0 &&
        (parleyEmpAfter.stance === 'neutral' || parleyEmpAfter.stance === 'trade_pact') &&
        scenParley.state.totalSummitsConvened === 1,
      'summit_parley deducts exact Silver + Meals summit cost, clears ultimatum, and lifts rival to neutral/trade_pact'
    );

    // 6C. Path 3: defy_crusade -> genuine un-nerfed raid alert -> survival Valor Prestige!
    const scenDefy = spawnUltimatumScenario(5253);
    check(Boolean(scenDefy.ultId), 'Ultimatum generated cleanly for defy_crusade test');
    const defyUlt = scenDefy.state.activeUltimatums.find((u) => u.id === scenDefy.ultId)!;
    const defyPool = makeRichSupplies();
    const defySnapBefore = poolSnapshot(defyPool);
    const defyRes = resolveCrusadeUltimatum(
      scenDefy.state,
      scenDefy.ultId,
      'defy_crusade',
      defyPool,
      scenDefy.day
    );
    const defySummary = getRivalGeopoliticsSummary(scenDefy.state);
    check(
      defyRes.ok &&
        poolSnapshot(defyPool) === defySnapBefore &&
        defyRes.raidTriggered !== null &&
        defyRes.raidTriggered.defied === true &&
        defyRes.raidTriggered.raidStrength === defyUlt.projectedRaidStrength &&
        defyRes.raidTriggered.raiderForceMultiplier === defyUlt.projectedRaiderMultiplier &&
        defyRes.raidTriggered.raiderForceMultiplier >= 1.15 &&
        defyRes.raidTriggered.valorPrestigeReward >= 30 &&
        defySummary.raidAlertActive === true &&
        scenDefy.state.totalCrusadesDefied === 1,
      'defy_crusade charges 0 tribute, triggers genuine un-nerfed Crusade Raid alert flag with exact strength & valor reward'
    );
    assertNoSnakeCase([defyRes.reason, defyRes.chronicleEntry, defyRes.aiMindEntry], check, 'defy_crusade logs');

    // Peace Summit cannot magically cancel an already-marching defied Crusade Raid!
    const cancelAttemptSnap = poolSnapshot(defyPool);
    const cancelAttempt = convenePeaceSummit(scenDefy.state, defyUlt.empireId, defyPool, scenDefy.day);
    check(
      !cancelAttempt.ok &&
        cancelAttempt.code === 'empire_at_crusade' &&
        poolSnapshot(defyPool) === cancelAttemptSnap &&
        scenDefy.state.activeRaidAlerts.length === 1,
      'Peace Summit cannot cancel an already-marching defied Crusade Raid (zero exploit/nerf)'
    );

    // Surviving the Crusade Raid awards exact Valor Prestige and clears raidAlertActive
    const raidAlertId = defyRes.raidTriggered!.id;
    const expectedValor = defyRes.raidTriggered!.valorPrestigeReward;
    const winRes = recordCrusadeRaidOutcome(scenDefy.state, raidAlertId, true, scenDefy.day + 1);
    const postWinSummary = getRivalGeopoliticsSummary(scenDefy.state);
    check(
      winRes.ok &&
        winRes.valorPrestigeAwarded === expectedValor &&
        scenDefy.state.totalValorPrestige === expectedValor &&
        scenDefy.state.totalCrusadeRaidsRepelled === 1 &&
        postWinSummary.raidAlertActive === false,
      'Surviving defied Crusade Raid awards exact Valor Prestige, increments repelled count, and clears raidAlertActive'
    );
    assertNoSnakeCase([winRes.reason, winRes.chronicleEntry, winRes.aiMindEntry], check, 'Raid victory logs');

    // Defeat path awards 0 Valor Prestige
    const scenLoss = spawnUltimatumScenario(5254);
    const lossDefy = resolveCrusadeUltimatum(
      scenLoss.state,
      scenLoss.ultId,
      'defy_crusade',
      makeRichSupplies(),
      scenLoss.day
    );
    const lossRes = recordCrusadeRaidOutcome(
      scenLoss.state,
      lossDefy.raidTriggered!.id,
      false,
      scenLoss.day + 1
    );
    check(
      lossRes.ok &&
        lossRes.valorPrestigeAwarded === 0 &&
        scenLoss.state.totalValorPrestige === 0 &&
        lossRes.moodDelta < 0,
      'Crusade Raid defeat awards 0 Valor Prestige and applies honest morale loss'
    );

    // Missing ultimatum / missing raid guards
    const missingUltRes = resolveCrusadeUltimatum(
      scenDefy.state,
      'ult-9999',
      'pay_tribute',
      defyPool,
      scenDefy.day
    );
    const missingRaidRes = recordCrusadeRaidOutcome(scenDefy.state, 'raid-9999', true, scenDefy.day);
    check(
      !missingUltRes.ok &&
        missingUltRes.code === 'ultimatum_not_found' &&
        !missingRaidRes.ok &&
        missingRaidRes.code === 'raid_not_found',
      'Invalid ultimatum and raid alert IDs fail cleanly without mutation'
    );

    // =========================================================================
    // 7. Read-Only Summary, Plain-English Hygiene & < 2.0 KB Lossless Save Round-Trip
    // =========================================================================
    // Build a worst-case maxed-out state (5 mutated empires, 3 blocs, 2 missionaries, 2 ultimatums, 2 raid alerts, 6 chronicle, 4 AI mind)
    const maxState = createRivalGeopoliticsState(5299, 64);
    maxState.lastSimulatedDay = 64;
    maxState.nextUltimatumSeq = 19;
    maxState.nextMissionarySeq = 14;
    maxState.nextRaidSeq = 9;
    maxState.nextBlocSeq = 7;
    maxState.totalSummitsConvened = 6;
    maxState.totalMissionariesResolved = 8;
    maxState.totalTributesPaid = 3;
    maxState.totalCrusadesDefied = 4;
    maxState.totalCrusadeRaidsRepelled = 3;
    maxState.totalValorPrestige = 165;
    maxState.coalitionThreat = 62;
    maxState.counterCoalitionDeterrence = 34;

    maxState.blocs = [
      {
        id: 'bloc-trade-1',
        name: 'Freeport Trade League',
        kind: 'trade_bloc',
        leaderId: 'solstice_synod',
        memberIds: ['solstice_synod', 'emerald_covenant'],
        formedDay: 14,
        threatLevel: 0,
      },
      {
        id: 'bloc-anti-2',
        name: 'Anti-Ascension Containment Pact',
        kind: 'anti_colony_coalition',
        leaderId: 'iron_crown_dominion',
        memberIds: ['iron_crown_dominion', 'cyber_archon_cult'],
        formedDay: 28,
        threatLevel: 62,
      },
      {
        id: COUNTER_COALITION_BLOC_ID,
        name: 'Frontier Counter-Coalition Pact',
        kind: 'counter_coalition',
        leaderId: 'ashen_freehold',
        memberIds: ['ashen_freehold'],
        formedDay: 31,
        threatLevel: 0,
      },
    ];

    maxState.empires[0].territoryCount = 8;
    maxState.empires[0].militaryStrength = 96;
    maxState.empires[0].relation = -88;
    maxState.empires[0].stance = 'crusade';
    maxState.empires[0].coalitionId = 'bloc-anti-2';
    maxState.empires[0].crusadeActiveUntilDay = 70;
    maxState.empires[0].expansionCount = 5;
    maxState.empires[0].skirmishesWon = 4;

    maxState.empires[1].territoryCount = 5;
    maxState.empires[1].militaryStrength = 72;
    maxState.empires[1].relation = 0; // Explicit zero relation round-trip test!
    maxState.empires[1].stance = 'neutral';
    maxState.empires[1].coalitionId = 'bloc-trade-1';
    maxState.empires[1].truceUntilDay = 69;

    maxState.empires[2].territoryCount = 4;
    maxState.empires[2].militaryStrength = 64;
    maxState.empires[2].relation = 78;
    maxState.empires[2].stance = 'allied';
    maxState.empires[2].coalitionId = COUNTER_COALITION_BLOC_ID;
    maxState.empires[2].lastSummitDay = 55;

    maxState.empires[3].territoryCount = 4;
    maxState.empires[3].militaryStrength = 58;
    maxState.empires[3].relation = 34;
    maxState.empires[3].stance = 'trade_pact';
    maxState.empires[3].coalitionId = 'bloc-trade-1';

    maxState.empires[4].territoryCount = 6;
    maxState.empires[4].militaryStrength = 91;
    maxState.empires[4].relation = -74;
    maxState.empires[4].stance = 'crusade';
    maxState.empires[4].coalitionId = 'bloc-anti-2';
    maxState.empires[4].crusadeActiveUntilDay = 68;

    maxState.activeMissionaries = [
      {
        id: 'mis-12',
        empireId: 'solstice_synod',
        empireName: 'Solstice Synod',
        ethos: 'solstice_orthodox',
        ethosLabel: 'Solstice Orthodox',
        doctrineTheme: 'Solar Orthodoxy vs Colony Tolerance',
        themeIndex: 1,
        arrivedDay: 62,
        expiresDay: 66,
        intensity: 3,
        counterCost: { silver: 105, books: 3 },
      },
      {
        id: 'mis-13',
        empireId: 'iron_crown_dominion',
        empireName: 'Iron Crown Dominion',
        ethos: 'iron_martial',
        ethosLabel: 'Iron Martial',
        doctrineTheme: 'Martial Discipline vs Civic Pluralism',
        themeIndex: 0, // Explicit 0 themeIndex round-trip test!
        arrivedDay: 63,
        expiresDay: 67,
        intensity: 2,
        counterCost: { silver: 85, books: 2 },
      },
    ];

    maxState.activeUltimatums = [
      {
        id: 'ult-17',
        empireId: 'iron_crown_dominion',
        empireName: 'Iron Crown Dominion',
        ethos: 'iron_martial',
        ethosLabel: 'Iron Martial',
        issuedDay: 63,
        deadlineDay: 66,
        reason: 'Enforces an Anti-Colony Coalition mandate demanding immediate submission.',
        reasonIndex: 3,
        tributeCost: { silver: 310, steel: 68, meal: 28 },
        summitCost: { silver: 265, meal: 38 },
        projectedRaidStrength: 98,
        projectedRaiderMultiplier: 1.61,
        valorPrestigeOnSurvival: 62,
      },
      {
        id: 'ult-18',
        empireId: 'cyber_archon_cult',
        empireName: 'Cyber-Archon Cult',
        ethos: 'cyber_singularity',
        ethosLabel: 'Cyber Singularity',
        issuedDay: 64,
        deadlineDay: 67,
        reason: 'Condemns your unorthodox alien blueprints as a threat to regional order.',
        reasonIndex: 1,
        tributeCost: { silver: 285, steel: 66, meal: 24 },
        summitCost: { silver: 235, meal: 34 },
        projectedRaidStrength: 94,
        projectedRaiderMultiplier: 1.59,
        valorPrestigeOnSurvival: 61,
      },
    ];

    maxState.activeRaidAlerts = [
      {
        id: 'raid-7',
        empireId: 'iron_crown_dominion',
        empireName: 'Iron Crown Dominion',
        triggeredDay: 63,
        raidStrength: 98,
        raiderForceMultiplier: 1.61,
        valorPrestigeReward: 62,
        defied: true,
        reason: 'Colony defied the Crusade Ultimatum and prepared for battle.',
        reasonIndex: 0,
      },
      {
        id: 'raid-8',
        empireId: 'cyber_archon_cult',
        empireName: 'Cyber-Archon Cult',
        triggeredDay: 64,
        raidStrength: 94,
        raiderForceMultiplier: 1.59,
        valorPrestigeReward: 61,
        defied: false,
        reason: 'Crusade Ultimatum deadline expired without tribute or peace summit.',
        reasonIndex: 1,
      },
    ];

    maxState.chronicle = [
      { day: 58, kind: 'expansion', text: 'Iron Crown Dominion annexed a frontier march, expanding to 8 territories.' },
      { day: 59, kind: 'skirmish', text: 'Border skirmish: Iron Crown Dominion seized a province from Emerald Covenant.' },
      { day: 60, kind: 'bloc_formed', text: 'Iron Crown Dominion and 1 rival(s) formed Anti-Ascension Containment Pact.' },
      { day: 61, kind: 'counter_coalition', text: 'Ashen Freehold signed the Frontier Counter-Coalition Pact, bolstering deterrence.' },
      { day: 63, kind: 'ultimatum', text: 'Iron Crown Dominion issued a 3-day Crusade Ultimatum (deadline Day 66).' },
      { day: 64, kind: 'crusade_raid', text: 'Colony defied Cyber-Archon Cult; a Crusade Raid (power 94) is inbound!' },
    ];

    maxState.aiMindLog = [
      { day: 60, text: 'Coalition alert: Anti-Ascension Containment Pact formed (threat 62%).' },
      { day: 61, text: 'Ashen Freehold joined Counter-Coalition (deterrence 34%, threat 62%).' },
      { day: 63, text: 'Ultimatum from Iron Crown Dominion: answer by Day 66 or face Crusade.' },
      { day: 64, text: 'Defied Cyber-Archon Cult! Brace for strength 94 raid (+61 valor on win).' },
    ];

    // Summary must be strictly read-only
    const beforeSummaryJson = JSON.stringify(maxState);
    const maxSummary = getRivalGeopoliticsSummary(maxState);
    check(
      JSON.stringify(maxState) === beforeSummaryJson,
      'getRivalGeopoliticsSummary is strictly read-only with zero state mutation'
    );

    // Check every user-facing summary string has zero raw snake_case leaks
    const userFacingSummaryStrings: (string | null)[] = [
      maxSummary.headline,
      maxSummary.aiMindDigest,
      formatRivalGeopoliticsChronicleDigest(maxState),
      ...maxSummary.recentChronicle,
      ...maxSummary.empires.flatMap((e) => [
        e.name,
        e.ethosLabel,
        e.capitalName,
        e.leaderTitle,
        e.stanceLabel,
        e.coalitionName,
        e.coalitionKindLabel,
      ]),
      ...maxSummary.blocs.flatMap((b) => [b.name, b.kindLabel, b.leaderName, ...b.memberNames]),
      ...maxSummary.activeUltimatums.flatMap((u) => [u.empireName, u.ethosLabel, u.reason]),
      ...maxSummary.activeMissionaries.flatMap((m) => [m.empireName, m.ethosLabel, m.doctrineTheme]),
      ...maxSummary.activeRaidAlerts.flatMap((r) => [r.empireName, r.reason]),
    ];
    assertNoSnakeCase(userFacingSummaryStrings, check, 'Full RivalGeopoliticsSummary & digests');

    // Compact serialization strictly < 2.0 KB (< 2048 B) AND 100% lossless round-trip!
    const serializedMax = serializeRivalGeopolitics(maxState);
    const maxBytes = getRivalGeopoliticsSaveBytes(maxState);
    check(
      maxBytes < RIVAL_GEOPOLITICS_MAX_SAVE_BYTES && maxBytes === new TextEncoder().encode(serializedMax).length,
      `Worst-case maxed-out geopolitics save stays strictly < 2.0 KB (${maxBytes} B < ${RIVAL_GEOPOLITICS_MAX_SAVE_BYTES} B)`
    );

    const restoredMax = deserializeRivalGeopolitics(serializedMax);
    check(
      JSON.stringify(restoredMax) === JSON.stringify(maxState),
      'Worst-case maxed-out compact serialization round-trips 100% losslessly (deep byte equality)'
    );
    check(
      JSON.stringify(getRivalGeopoliticsSummary(restoredMax)) === JSON.stringify(maxSummary) &&
        buildRivalGeopoliticsAiMindDigest(restoredMax) === maxSummary.aiMindDigest,
      'getRivalGeopoliticsSummary and AI Mind digest match 100% identically after save/load round-trip'
    );
    check(
      restoredMax.empires[1].relation === 0 && restoredMax.activeMissionaries[1].themeIndex === 0,
      'Zero values (relation === 0, themeIndex === 0) round-trip cleanly without fallback corruption'
    );

    // Corrupt JSON fallback
    const corruptFallback = deserializeRivalGeopolitics('{corrupt-json');
    check(
      corruptFallback.empires.length === 5 &&
        corruptFallback.blocs.length === 0 &&
        corruptFallback.activeUltimatums.length === 0,
      'Corrupt save JSON gracefully falls back to a valid default 5-empire state'
    );

    // =========================================================================
    // 8. Deterministic Seed Parity, Save/Load Replay Parity & Static Source Hygiene
    // =========================================================================
    const runDeterministicCampaign = (seed: number, reloadAtDay?: number) => {
      let s = createRivalGeopoliticsState(seed, 1);
      const p = makeRichSupplies();
      for (let d = 1; d <= 30; d += 1) {
        stepRivalGeopoliticsDaily(s, {
          day: d,
          colonyPop: 6 + Math.floor(d / 2),
          colonyWealth: 1000 + d * 220,
          colonyIdeoligion: d >= 14 ? 'archon_logic_creed' : 'church_of_dawn',
          daughterColonies: d >= 12 ? 2 : 0,
          alienBlueprints: d >= 14 ? 3 : 0,
        });
        if (d === 10) {
          const friendly = s.empires.find((e) => e.relation >= COUNTER_COALITION_MIN_RELATION);
          if (friendly) forgeCounterCoalition(s, friendly.id, p, d);
        }
        if (s.activeMissionaries.length > 0 && d % 3 === 0) {
          dispatchCounterMissionary(s, s.activeMissionaries[0].empireId, p, d, 'counter_debate');
        }
        if (s.activeUltimatums.length > 0) {
          const u = s.activeUltimatums[0];
          const choice = d % 2 === 0 ? 'summit_parley' : 'defy_crusade';
          resolveCrusadeUltimatum(s, u.id, choice, p, d);
        }
        if (s.activeRaidAlerts.length > 0) {
          recordCrusadeRaidOutcome(s, s.activeRaidAlerts[0].id, true, d);
        }
        if (reloadAtDay !== undefined && d === reloadAtDay) {
          s = deserializeRivalGeopolitics(serializeRivalGeopolitics(s));
        }
      }
      return {
        serialized: serializeRivalGeopolitics(s),
        pool: poolSnapshot(p),
        bytes: getRivalGeopoliticsSaveBytes(s),
      };
    };

    const runA = runDeterministicCampaign(7752);
    const runB = runDeterministicCampaign(7752);
    const runReloaded = runDeterministicCampaign(7752, 15);
    const runDiffSeed = runDeterministicCampaign(7753);

    check(
      runA.serialized === runB.serialized && runA.pool === runB.pool,
      'Identical seed produces 100% byte-identical 30-day geopolitical state and supply balances'
    );
    check(
      runA.serialized === runReloaded.serialized && runA.pool === runReloaded.pool,
      'Mid-campaign save/load at Day 15 replays identically to uninterrupted Day 1..30 simulation'
    );
    check(
      runA.serialized !== runDiffSeed.serialized,
      'Distinct seeds diverge cleanly into distinct geopolitical histories'
    );
    check(
      runA.bytes < RIVAL_GEOPOLITICS_MAX_SAVE_BYTES,
      `30-day active campaign save stays strictly < 2.0 KB (${runA.bytes} B)`
    );

    // Unaddressed missionary wave expiration causes honest debate mood/faith penalty
    const expMisState = createRivalGeopoliticsState(5266, 1);
    let sawExpiredMissionary = false;
    for (let d = 2; d <= 20; d += 1) {
      const r = stepRivalGeopoliticsDaily(expMisState, {
        day: d,
        colonyPop: 10,
        colonyWealth: 2600,
        colonyIdeoligion: 'church_of_singularity',
        daughterColonies: 0,
        alienBlueprints: 2,
      });
      if (r.moodDelta < 0 && r.faithDelta < 0) {
        sawExpiredMissionary = true;
        break;
      }
    }
    check(
      sawExpiredMissionary,
      'Unaddressed Ideoligion Missionary waves expire with authentic negative mood and faith debate consequences'
    );

    // Summary counters & invalid empire guards
    check(
      maxSummary.counterCoalitionCount === 1 &&
        maxSummary.antiColonyMemberCount === 2 &&
        maxSummary.hostileOrCrusadeCount === 2 &&
        maxSummary.raidAlertActive === true &&
        maxSummary.debateActive === true &&
        maxSummary.totalValorPrestige === 165 &&
        maxSummary.saveBytes === maxBytes,
      'getRivalGeopoliticsSummary accurately exposes all bloc counts, alert flags, valor prestige, and save byte telemetry'
    );

    const badEmpPool = makeRichSupplies();
    const badEmpSnap = poolSnapshot(badEmpPool);
    const badId = 'unknown_empire' as RivalEmpireId;
    const badSummit = convenePeaceSummit(maxState, badId, badEmpPool, 65);
    const badMis = dispatchCounterMissionary(maxState, badId, badEmpPool, 65);
    const badCc = forgeCounterCoalition(maxState, badId, badEmpPool, 65);
    check(
      !badSummit.ok &&
        badSummit.code === 'empire_not_found' &&
        !badMis.ok &&
        badMis.code === 'empire_not_found' &&
        !badCc.ok &&
        badCc.code === 'empire_not_found' &&
        poolSnapshot(badEmpPool) === badEmpSnap,
      'Invalid empire IDs are cleanly rejected across all diplomatic actions with 0 supply deduction'
    );

    // Static hygiene audits (0 non-seeded RNG, 0 runtime-bridge imports, 0 UI imports, 0 legacy URL-to-path helper)
    const corePath = path.resolve(process.cwd(), 'src/game/systems/rivalGeopolitics.ts');
    const coreText = fs.readFileSync(corePath, 'utf8');
    const forbiddenRng = ['Math', '.random'].join('');
    const forbiddenBridge = ['liveRuntime', 'Bridge'].join('');
    const forbiddenFileUrl = ['fileURL', 'ToPath'].join('');
    check(
      !coreText.includes(forbiddenRng),
      'src/game/systems/rivalGeopolitics.ts contains zero non-seeded RNG calls'
    );
    check(
      !coreText.includes(forbiddenBridge),
      'src/game/systems/rivalGeopolitics.ts contains zero runtime-bridge imports or references'
    );
    check(
      !/from\s+['"]react['"]|from\s+['"][^'"]*components\//.test(coreText),
      'src/game/systems/rivalGeopolitics.ts contains zero React or UI component imports'
    );

    const testPath = path.resolve(process.cwd(), 'tests/wave52RivalGeopolitics.test.ts');
    const testText = fs.readFileSync(testPath, 'utf8');
    check(
      !testText.includes(forbiddenFileUrl),
      'tests/wave52RivalGeopolitics.test.ts uses path.resolve(process.cwd()) without legacy URL-to-path helper'
    );
  } finally {
    Math.random = originalMathRandom;
  }

  const passed = failures.length === 0;
  const summary = passed
    ? `PASS: Wave 52 Track 1 Living World Rival Empire Geopolitics, Ideoligion Crusades & Peace Summits Core (${assertions} assertions passed)`
    : `FAIL: Wave 52 Track 1 (${failures.length} failed out of ${assertions}):\n${failures.join('\n')}`;

  return { passed, assertions, summary };
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1] && process.argv[1].includes('wave52RivalGeopolitics'));

if (isDirectRun) {
  const result = runWave52RivalGeopoliticsTests();
  console.log(result.summary);
  if (!result.passed) {
    process.exit(1);
  }
}
