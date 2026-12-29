import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  EXPERIMENTAL_INNOVATION_CATALOG,
  EXPERIMENTAL_INNOVATION_IDS,
  EXPERIMENTAL_INNOVATION_MAX_SAVE_BYTES,
  FRONTIER_DOMAINS,
  INNOVATION_MODIFIER_CAPS,
  INNOVATION_RESOURCE_KEYS,
  MAX_PENDING_PROPOSALS,
  buildInnovationAiMindDigest,
  createExperimentalInnovationState,
  deserializeExperimentalInnovationState,
  formatInnovationChronicleDigest,
  fundInnovationProposal,
  getActiveInnovationModifiers,
  getExperimentalInnovationDef,
  getExperimentalInnovationSaveBytes,
  proposeColonyInnovation,
  serializeExperimentalInnovationState,
  stepExperimentalInnovationLab,
  type ColonyResourcePool,
  type InnovationModifiers,
  type InnovationSkillKey,
} from '../src/game/systems/experimentalInnovation';

const ALL_TECHS = [
  'stonecutting',
  'electricity',
  'grand_architecture',
  'medicine_craft',
  'mechanized_farming',
  'precision_turrets',
  'fabrication',
  'bionic_surgery',
] as const;

const MASTER_SKILLS: Readonly<Record<InnovationSkillKey, number>> = {
  shooting: 12,
  melee: 10,
  construction: 12,
  mining: 10,
  growing: 12,
  cooking: 12,
  medical: 12,
  intellectual: 12,
};

function makeRichResources(): ColonyResourcePool {
  return {
    wood: 2000,
    steel: 3000,
    stone: 2000,
    component: 100,
    chemfuel: 800,
    silver: 5000,
  };
}

export async function runWave43ExperimentalInnovationTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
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
    throw new Error('Math.random() is strictly forbidden in Experimental Innovation Engine!');
  };

  try {
    // =========================================================================
    // 1. Catalog Integrity: 6 Frontier Domains & 12 Distinct Innovations
    // =========================================================================
    check(FRONTIER_DOMAINS.length === 6, 'Exactly 6 Frontier Domains are defined');
    check(
      EXPERIMENTAL_INNOVATION_CATALOG.length === 12,
      'Catalog defines at least 12 distinct experimental innovations (12 found)'
    );
    check(
      new Set(EXPERIMENTAL_INNOVATION_IDS).size === 12,
      'All 12 innovation IDs are unique'
    );

    for (const domain of FRONTIER_DOMAINS) {
      const count = EXPERIMENTAL_INNOVATION_CATALOG.filter((d) => d.domain === domain).length;
      check(count >= 2, `Domain '${domain}' has at least 2 innovations (${count})`);
    }

    for (const def of EXPERIMENTAL_INNOVATION_CATALOG) {
      const totalCost = INNOVATION_RESOURCE_KEYS.reduce((acc, k) => acc + (def.cost[k] ?? 0), 0);
      const modCount = Object.values(def.modifiers).filter((v) => (v ?? 0) > 0).length;
      check(
        totalCost > 0 &&
          def.durationDays >= 3 &&
          def.techGate.length >= 1 &&
          Object.keys(def.skillGate).length >= 1 &&
          modCount >= 2 &&
          !def.title.includes('_') &&
          !def.summary.includes('_'),
        `Innovation '${def.id}' has real cost, tech/skill gates, duration, modifiers, and plain-English copy`
      );
    }

    // =========================================================================
    // 2. Initial State, Gate Enforcement & Deterministic Proposal Selection
    // =========================================================================
    const state = createExperimentalInnovationState(4301, 1);
    const initialMods = getActiveInnovationModifiers(state);
    check(
      Object.values(initialMods).every((v) => v === 0),
      'Fresh innovation state grants zero free modifiers'
    );

    // Day too early
    const earlyProp = proposeColonyInnovation(state, {
      day: 5,
      proposerName: 'Mira',
      innovationId: 'geothermal_greenhouse_dome',
      colonySkills: MASTER_SKILLS,
      unlockedTechs: ALL_TECHS,
    });
    check(!earlyProp.ok && earlyProp.reason === 'day_too_early', 'Refuses proposal before minDay');

    // Missing tech gate
    const noTechProp = proposeColonyInnovation(state, {
      day: 14,
      proposerName: 'Mira',
      innovationId: 'geothermal_greenhouse_dome',
      colonySkills: MASTER_SKILLS,
      unlockedTechs: ['stonecutting'],
    });
    check(
      !noTechProp.ok &&
        noTechProp.reason === 'missing_tech' &&
        noTechProp.missingTechs?.includes('electricity') === true,
      'Refuses proposal when required technology is missing'
    );

    // Missing skill gate
    const lowSkillProp = proposeColonyInnovation(state, {
      day: 14,
      proposerName: 'Mira',
      innovationId: 'geothermal_greenhouse_dome',
      colonySkills: { growing: 3, intellectual: 2 },
      unlockedTechs: ALL_TECHS,
    });
    check(
      !lowSkillProp.ok &&
        lowSkillProp.reason === 'missing_skill' &&
        lowSkillProp.missingSkills?.growing?.required === 6,
      'Refuses proposal when required colonist skill is too low'
    );

    // Valid explicit proposal
    const validProp = proposeColonyInnovation(state, {
      day: 14,
      proposerName: 'Mira',
      innovationId: 'geothermal_greenhouse_dome',
      colonySkills: MASTER_SKILLS,
      unlockedTechs: ALL_TECHS,
    });
    check(
      validProp.ok &&
        validProp.proposal?.id === 'geothermal_greenhouse_dome' &&
        state.proposals.length === 1 &&
        state.chronicle.length === 1,
      'Valid explicit proposal succeeds and appends Chronicle entry'
    );

    // Duplicate proposal refused
    const dupProp = proposeColonyInnovation(state, {
      day: 14,
      proposerName: 'Taro',
      innovationId: 'geothermal_greenhouse_dome',
      colonySkills: MASTER_SKILLS,
      unlockedTechs: ALL_TECHS,
    });
    check(!dupProp.ok && dupProp.reason === 'already_proposed', 'Duplicate proposal is refused');

    // Auto-proposal & queue cap
    for (let i = 0; i < MAX_PENDING_PROPOSALS - 1; i++) {
      const autoProp = proposeColonyInnovation(state, {
        day: 22,
        proposerName: `Colonist ${i + 1}`,
        colonySkills: MASTER_SKILLS,
        unlockedTechs: ALL_TECHS,
      });
      check(autoProp.ok && Boolean(autoProp.proposal), `Auto-proposal #${i + 1} succeeds deterministically`);
    }
    const overflowProp = proposeColonyInnovation(state, {
      day: 22,
      proposerName: 'Extra',
      colonySkills: MASTER_SKILLS,
      unlockedTechs: ALL_TECHS,
    });
    check(
      !overflowProp.ok && overflowProp.reason === 'proposal_queue_full',
      'Enforces MAX_PENDING_PROPOSALS queue cap'
    );

    // =========================================================================
    // 3. Real-Cost Debit & Strict Zero-Mutation Shortfall Refusal
    // =========================================================================
    const brokeResources: ColonyResourcePool = {
      wood: 40,
      steel: 50, // needs 90
      stone: 60,
      component: 1, // needs 3
      chemfuel: 20,
      silver: 120,
    };
    const brokeSnapshot = JSON.stringify(brokeResources);
    const shortfallFund = fundInnovationProposal(state, {
      day: 14,
      innovationId: 'geothermal_greenhouse_dome',
      resources: brokeResources,
      colonySkills: MASTER_SKILLS,
      unlockedTechs: ALL_TECHS,
    });
    check(
      !shortfallFund.ok &&
        shortfallFund.reason === 'insufficient_resources' &&
        shortfallFund.shortfalls?.steel === 40 &&
        shortfallFund.shortfalls?.component === 2,
      'Shortfall funding refuses with exact resource shortfalls'
    );
    check(
      JSON.stringify(brokeResources) === brokeSnapshot && state.activeId === null,
      'Shortfall refusal causes zero resource mutation and zero state mutation'
    );

    // Reserve floor guard
    const exactResources: ColonyResourcePool = {
      wood: 40,
      steel: 90,
      stone: 60,
      component: 3,
      chemfuel: 20,
      silver: 120,
    };
    const reserveBlocked = fundInnovationProposal(state, {
      day: 14,
      innovationId: 'geothermal_greenhouse_dome',
      resources: exactResources,
      reserves: { steel: 30 },
      colonySkills: MASTER_SKILLS,
      unlockedTechs: ALL_TECHS,
    });
    check(
      !reserveBlocked.ok &&
        reserveBlocked.reason === 'insufficient_resources' &&
        reserveBlocked.shortfalls?.steel === 30 &&
        exactResources.steel === 90,
      'Reserve floor blocks funding without mutating resources'
    );

    // Valid real-cost funding
    const resPool = makeRichResources();
    const defGeo = getExperimentalInnovationDef('geothermal_greenhouse_dome')!;
    const woodBefore = resPool.wood;
    const steelBefore = resPool.steel;
    const stoneBefore = resPool.stone;
    const compBefore = resPool.component;
    const chemBefore = resPool.chemfuel;
    const silverBefore = resPool.silver;

    const funded = fundInnovationProposal(state, {
      day: 14,
      innovationId: 'geothermal_greenhouse_dome',
      resources: resPool,
      colonySkills: MASTER_SKILLS,
      unlockedTechs: ALL_TECHS,
    });
    check(
      funded.ok &&
        state.activeId === 'geothermal_greenhouse_dome' &&
        resPool.wood === woodBefore - (defGeo.cost.wood ?? 0) &&
        resPool.steel === steelBefore - (defGeo.cost.steel ?? 0) &&
        resPool.stone === stoneBefore - (defGeo.cost.stone ?? 0) &&
        resPool.component === compBefore - (defGeo.cost.component ?? 0) &&
        resPool.chemfuel === chemBefore - (defGeo.cost.chemfuel ?? 0) &&
        resPool.silver === silverBefore - (defGeo.cost.silver ?? 0),
      'Valid funding debits exact Wood/Steel/Stone/Component/Chemfuel/Silver costs'
    );

    // Second concurrent funding refused with zero debit
    const secondProposalId = state.proposals.find((p) => p.status === 'proposed')!.id;
    const steelMid = resPool.steel;
    const concurrentBlocked = fundInnovationProposal(state, {
      day: 14,
      innovationId: secondProposalId,
      resources: resPool,
      colonySkills: MASTER_SKILLS,
      unlockedTechs: ALL_TECHS,
    });
    check(
      !concurrentBlocked.ok &&
        concurrentBlocked.reason === 'another_project_active' &&
        resPool.steel === steelMid,
      'Refuses funding a second innovation while one is active without debiting resources'
    );

    // =========================================================================
    // 4. Multi-Day R&D Progression, Breakthroughs vs Setbacks & Completion
    // =========================================================================
    const step1 = stepExperimentalInnovationLab(state, {
      day: 15,
      dtDays: 1,
      researcherSkill: 8,
      researcherName: 'Mira',
    });
    check(
      step1.progressed && step1.progressAfterPct > step1.progressBeforePct && step1.progressAfterPct < 100,
      'Single-day lab step advances progress realistically between 0% and 100%'
    );

    // Step to completion
    let safetyDays = 0;
    let finishedId: string | null = null;
    while (state.activeId !== null && safetyDays < 12) {
      safetyDays += 1;
      const stepRes = stepExperimentalInnovationLab(state, {
        day: 15 + safetyDays,
        dtDays: 1,
        researcherSkill: 8,
        researcherName: 'Mira',
      });
      if (stepRes.completedId) finishedId = stepRes.completedId;
    }
    check(
      finishedId === 'geothermal_greenhouse_dome' &&
        state.activeId === null &&
        state.completed.length === 1,
      'Multi-day R&D completes Geothermal Greenhouse Dome and activates it'
    );

    const singleMods = getActiveInnovationModifiers(state);
    check(
      singleMods.cropYieldBonusPct === 16 && singleMods.coldSnapResiliencePct === 22,
      'Completed Geothermal Greenhouse Dome grants exact expected modifiers'
    );

    // Re-proposing completed innovation is refused
    const reproposeDone = proposeColonyInnovation(state, {
      day: 25,
      proposerName: 'Mira',
      innovationId: 'geothermal_greenhouse_dome',
      colonySkills: MASTER_SKILLS,
      unlockedTechs: ALL_TECHS,
    });
    check(
      !reproposeDone.ok && reproposeDone.reason === 'already_completed',
      'Completed innovation cannot be proposed again'
    );

    // Verify authentic seeded breakthroughs AND minor lab setbacks occur across seeds
    let observedBreakthroughs = 0;
    let observedSetbacks = 0;
    for (let seed = 100; seed < 140; seed++) {
      const sTrial = createExperimentalInnovationState(seed, 15);
      const rTrial = makeRichResources();
      proposeColonyInnovation(sTrial, {
        day: 15,
        proposerName: 'Nora',
        innovationId: 'acoustic_peace_bell',
        colonySkills: MASTER_SKILLS,
        unlockedTechs: ALL_TECHS,
      });
      fundInnovationProposal(sTrial, {
        day: 15,
        innovationId: 'acoustic_peace_bell',
        resources: rTrial,
        colonySkills: MASTER_SKILLS,
        unlockedTechs: ALL_TECHS,
      });
      for (let d = 1; d <= 6 && sTrial.activeId !== null; d++) {
        stepExperimentalInnovationLab(sTrial, {
          day: 15 + d,
          dtDays: 0.75,
          researcherSkill: 6,
          researcherName: 'Nora',
        });
      }
      observedBreakthroughs += sTrial.totalBreakthroughs;
      observedSetbacks += sTrial.totalSetbacks;
    }
    check(
      observedBreakthroughs > 0,
      `Seeded lab rolls authentically trigger breakthroughs (${observedBreakthroughs} across 40 seeds)`
    );
    check(
      observedSetbacks > 0,
      `Seeded lab rolls authentically trigger minor setbacks (${observedSetbacks} across 40 seeds)`
    );

    // =========================================================================
    // 5. Complete All 12 Innovations & Verify Hard-Capped Balanced Modifiers
    // =========================================================================
    const fullState = createExperimentalInnovationState(4399, 25);
    const fullResources = makeRichResources();
    let currentDay = 25;

    for (const def of EXPERIMENTAL_INNOVATION_CATALOG) {
      const pRes = proposeColonyInnovation(fullState, {
        day: currentDay,
        proposerName: 'Kael',
        innovationId: def.id,
        colonySkills: MASTER_SKILLS,
        unlockedTechs: ALL_TECHS,
      });
      check(pRes.ok, `Can propose all 12 catalog innovations: ${def.id}`);

      const fRes = fundInnovationProposal(fullState, {
        day: currentDay,
        innovationId: def.id,
        resources: fullResources,
        colonySkills: MASTER_SKILLS,
        unlockedTechs: ALL_TECHS,
      });
      check(fRes.ok, `Can fund all 12 catalog innovations with real resources: ${def.id}`);

      for (let step = 0; step < 10 && fullState.activeId !== null; step++) {
        currentDay += 1;
        stepExperimentalInnovationLab(fullState, {
          day: currentDay,
          dtDays: 1,
          researcherSkill: 10,
          researcherName: 'Kael',
        });
      }
    }

    check(
      fullState.completed.length === 12 && fullState.activeId === null,
      'All 12 innovations complete cleanly through full lifecycle'
    );

    const cappedMods = getActiveInnovationModifiers(fullState);
    for (const key of Object.keys(INNOVATION_MODIFIER_CAPS) as Array<keyof InnovationModifiers>) {
      check(
        cappedMods[key] >= 0 && cappedMods[key] <= INNOVATION_MODIFIER_CAPS[key],
        `Modifier '${key}' (${cappedMods[key]}) respects hard cap (${INNOVATION_MODIFIER_CAPS[key]})`
      );
    }
    check(
      cappedMods.tradePriceBonusPct === 12 &&
        cappedMods.cropYieldBonusPct === 25 &&
        cappedMods.moodStabilityBonus === 12 &&
        cappedMods.researchSpeedBonusPct === 25 &&
        cappedMods.surgerySuccessBonusPct === 20 &&
        cappedMods.haulSpeedBonusPct === 22,
      'Hard caps actively clamp stacked modifiers and prevent trade arbitrage (tradePriceBonusPct <= 12)'
    );

    // =========================================================================
    // 6. Plain-English Chronicle & AI Mind Thought Stream Digests
    // =========================================================================
    const chronicleLines = formatInnovationChronicleDigest(fullState, 5);
    const aiMindFull = buildInnovationAiMindDigest(fullState);
    const aiMindIdle = buildInnovationAiMindDigest(createExperimentalInnovationState(1, 1));

    check(
      chronicleLines.length === 5 &&
        chronicleLines.every((line) => line.startsWith('Day ') && !/[a-z]+_[a-z]+/.test(line)),
      'Chronicle digest outputs plain-English lines with zero raw snake_case IDs'
    );
    check(
      aiMindFull.completedCount === 12 &&
        aiMindFull.totalCatalogCount === 12 &&
        Object.values(aiMindFull.domainCoverage).every((n) => n === 2) &&
        !aiMindFull.headline.includes('_') &&
        !aiMindFull.summary.includes('_') &&
        aiMindFull.thoughts.length >= 1 &&
        aiMindFull.thoughts.every((t) => !/[a-z]+_[a-z]+/.test(t)),
      'AI Mind Thought Stream digest reports all 6 domains in clean plain English'
    );
    check(
      aiMindIdle.activeInnovationTitle === null &&
        aiMindIdle.completedCount === 0 &&
        aiMindIdle.headline.includes('idle'),
      'AI Mind Thought Stream reports calm idle status when no proposals exist'
    );

    // =========================================================================
    // 7. Ultra-Compact < 2 KB Lossless Save Round-Trip
    // =========================================================================
    const midState = createExperimentalInnovationState(777, 18);
    const midRes = makeRichResources();
    proposeColonyInnovation(midState, {
      day: 18,
      proposerName: 'Sora',
      innovationId: 'solar_night_market',
      colonySkills: MASTER_SKILLS,
      unlockedTechs: ALL_TECHS,
    });
    proposeColonyInnovation(midState, {
      day: 18,
      proposerName: 'Vex',
      innovationId: 'neural_triage_loom',
      colonySkills: MASTER_SKILLS,
      unlockedTechs: ALL_TECHS,
    });
    fundInnovationProposal(midState, {
      day: 18,
      innovationId: 'solar_night_market',
      resources: midRes,
      colonySkills: MASTER_SKILLS,
      unlockedTechs: ALL_TECHS,
    });
    stepExperimentalInnovationLab(midState, {
      day: 19,
      dtDays: 1.5,
      researcherSkill: 9,
      researcherName: 'Sora',
    });

    const midJson = serializeExperimentalInnovationState(midState);
    const midBytes = getExperimentalInnovationSaveBytes(midState);
    const midRestored = deserializeExperimentalInnovationState(midJson);
    check(
      midBytes < EXPERIMENTAL_INNOVATION_MAX_SAVE_BYTES,
      `Mid-research save payload is compact < 2 KB (${midBytes} bytes)`
    );
    check(
      midRestored.seed === midState.seed &&
        midRestored.day === midState.day &&
        midRestored.activeId === midState.activeId &&
        midRestored.proposals.length === midState.proposals.length &&
        midRestored.proposals[0].progressPct === midState.proposals[0].progressPct &&
        midRestored.totalBreakthroughs === midState.totalBreakthroughs &&
        midRestored.totalSetbacks === midState.totalSetbacks,
      'Mid-research state round-trips losslessly through serialize/deserialize'
    );

    // Worst-case full 12-innovation completed save < 2 KB
    const fullJson = serializeExperimentalInnovationState(fullState);
    const fullBytes = getExperimentalInnovationSaveBytes(fullState);
    const fullRestored = deserializeExperimentalInnovationState(fullJson);
    check(
      fullBytes < EXPERIMENTAL_INNOVATION_MAX_SAVE_BYTES,
      `Full 12-innovation completed save payload stays strictly < 2 KB (${fullBytes} bytes)`
    );
    check(
      fullRestored.completed.length === 12 &&
        JSON.stringify(getActiveInnovationModifiers(fullRestored)) === JSON.stringify(cappedMods),
      'Full 12-innovation state restores all completed records and modifiers losslessly'
    );

    // Corrupt JSON fallback
    const corruptRestored = deserializeExperimentalInnovationState('{broken-json');
    check(
      corruptRestored.completed.length === 0 && corruptRestored.activeId === null,
      'Corrupt JSON deserializes safely to clean default state'
    );

    // =========================================================================
    // 8. Bit-for-Bit Determinism & Zero Math.random() Source Audit
    // =========================================================================
    const runDeterministicScenario = (): string => {
      const s = createExperimentalInnovationState(202643, 16);
      const r = makeRichResources();
      proposeColonyInnovation(s, {
        day: 16,
        proposerName: 'Aria',
        colonySkills: MASTER_SKILLS,
        unlockedTechs: ALL_TECHS,
      });
      const chosen = s.proposals[0].id;
      fundInnovationProposal(s, {
        day: 16,
        innovationId: chosen,
        resources: r,
        colonySkills: MASTER_SKILLS,
        unlockedTechs: ALL_TECHS,
      });
      for (let d = 1; d <= 5 && s.activeId !== null; d++) {
        stepExperimentalInnovationLab(s, {
          day: 16 + d,
          dtDays: 1,
          researcherSkill: 9,
          researcherName: 'Aria',
        });
      }
      return serializeExperimentalInnovationState(s);
    };

    const runA = runDeterministicScenario();
    const runB = runDeterministicScenario();
    check(runA === runB, 'Identical seeded runs produce bit-for-bit identical serialized output');

    const srcPath = path.resolve(process.cwd(), 'src/game/systems/experimentalInnovation.ts');
    const srcText = await readFile(srcPath, 'utf8');
    check(
      !srcText.includes('Math.random'),
      'Source audit: src/game/systems/experimentalInnovation.ts contains 0 occurrences of Math.random'
    );
  } finally {
    Math.random = originalMathRandom;
  }

  if (failures.length > 0) {
    return {
      passed: false,
      assertions,
      summary: `${failures.length} failure(s) across ${assertions} assertions:\n${failures.join('\n')}`,
    };
  }

  return {
    passed: true,
    assertions,
    summary: `${assertions} assertions passed (6 Frontier Domains, 12 distinct innovations, real Wood/Steel/Stone/Component/Chemfuel/Silver debit & zero-mutation shortfall/gate refusal, multi-day R&D with seeded breakthroughs & setbacks, hard-capped balanced modifiers with no trade arbitrage, plain-English Chronicle & AI Mind digests, < 2 KB lossless save round-trip, 0 Math.random()).`,
  };
}

if (typeof process !== 'undefined' && process.argv[1]?.includes('wave43ExperimentalInnovation')) {
  runWave43ExperimentalInnovationTests()
    .then((res) => {
      console.log(`${res.passed ? 'PASS' : 'FAIL'} [wave43ExperimentalInnovation]: ${res.summary}`);
      if (!res.passed) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
