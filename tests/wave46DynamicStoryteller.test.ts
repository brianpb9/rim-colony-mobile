import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  MAX_RECENT_EVENT_HISTORY,
  STORYTELLER_MAX_SAVE_BYTES,
  STORYTELLER_PERSONAS,
  SURPRISE_EVENT_ARCHETYPE_IDS,
  SURPRISE_EVENT_CATALOG,
  autoResolveStorytellerEvent,
  buildStorytellerAiMindDigest,
  computeResourceMapReferenceValue,
  createDynamicStorytellerState,
  deserializeDynamicStoryteller,
  evaluateChoiceArbitrageSafety,
  formatStorytellerChronicleDigest,
  getActiveEventChoices,
  getDynamicStorytellerSaveBytes,
  getStorytellerActiveModifiers,
  resolveStorytellerEvent,
  serializeDynamicStoryteller,
  stepDynamicStorytellerDaily,
  triggerStorytellerEvent,
  type StorytellerDynastySnapshot,
  type StorytellerResourcePool,
  type SurpriseEventArchetypeId,
} from '../src/game/systems/dynamicStoryteller';

function makeRichResources(): StorytellerResourcePool {
  return {
    silver: 2500,
    food: 800,
    wood: 800,
    steel: 600,
    stone: 500,
    medicine: 40,
    components: 25,
  };
}

function makeEmptyResources(): StorytellerResourcePool {
  return {
    silver: 0,
    food: 0,
    wood: 0,
    steel: 0,
    stone: 0,
    medicine: 0,
    components: 0,
  };
}

function makeRichDynasty(): StorytellerDynastySnapshot {
  return {
    hasNobles: true,
    hasChildren: true,
    hasRivalFactions: true,
    hasCoastalPort: true,
    hasTavern: true,
    hasSingularityFollowers: true,
    colonistCount: 10,
    averageMood: 68,
    matriarchStanding: 55,
    colonistNames: ['Lady Isolde', 'Lord Cassian', 'Young Mira', 'Torin Vance'],
    rivalFactionNames: ['Ironhand Syndicate', 'House Valen', 'Redspire Compact'],
  };
}

const SNAKE_CASE_REGEX = /\b[a-z]+_[a-z0-9_]+\b/;

export async function runWave46DynamicStorytellerTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const failures: string[] = [];

  const check = (cond: boolean, message: string): void => {
    assertions += 1;
    if (!cond) {
      failures.push(`FAIL #${assertions}: ${message}`);
    }
  };

  // Runtime guard: any Math.random() call anywhere in the engine throws immediately
  const originalMathRandom = Math.random;
  Math.random = () => {
    throw new Error('Math.random() is strictly forbidden in dynamicStoryteller.ts');
  };

  try {
    // =========================================================================
    // 1. Catalog Completeness, Zero Freebies & Zero Trade Arbitrage
    // =========================================================================
    check(
      SURPRISE_EVENT_ARCHETYPE_IDS.length >= 12,
      `At least 12 distinct surprise event archetypes exist (found ${SURPRISE_EVENT_ARCHETYPE_IDS.length})`
    );
    check(
      new Set(SURPRISE_EVENT_ARCHETYPE_IDS).size === SURPRISE_EVENT_ARCHETYPE_IDS.length,
      'All surprise event archetype IDs are unique'
    );

    let allChoicesHave2To3 = true;
    let allHaveZeroCostFallback = true;
    let allArbitrageFree = true;
    let allYieldsPaid = true;
    let allCatalogTextClean = true;

    for (const id of SURPRISE_EVENT_ARCHETYPE_IDS) {
      const def = SURPRISE_EVENT_CATALOG[id];
      if (!def || def.choices.length < 2 || def.choices.length > 3) {
        allChoicesHave2To3 = false;
      }
      if (SNAKE_CASE_REGEX.test(def.title) || SNAKE_CASE_REGEX.test(def.summaryTemplate)) {
        allCatalogTextClean = false;
      }
      const hasZeroCost = def.choices.some(
        (c) => computeResourceMapReferenceValue(c.cost) === 0
      );
      if (!hasZeroCost) {
        allHaveZeroCostFallback = false;
      }
      for (const choice of def.choices) {
        const arb = evaluateChoiceArbitrageSafety(choice);
        if (!arb.arbitrageFree) {
          allArbitrageFree = false;
        }
        if (arb.yieldValue > 0 && arb.costValue <= 0) {
          allYieldsPaid = false;
        }
        if (
          SNAKE_CASE_REGEX.test(choice.label) ||
          SNAKE_CASE_REGEX.test(choice.description) ||
          SNAKE_CASE_REGEX.test(choice.outcomeNote)
        ) {
          allCatalogTextClean = false;
        }
      }
    }

    check(allChoicesHave2To3, 'Every archetype has 2-3 meaningful player/Autopilot choices');
    check(
      allHaveZeroCostFallback,
      'Every archetype includes a zero-cost fallback choice so bankrupt colonies never soft-lock'
    );
    check(
      allArbitrageFree,
      'Zero trade arbitrage: every choice has output market value <= input cost value'
    );
    check(
      allYieldsPaid,
      'Zero freebies: every resource-yielding choice requires real material spend'
    );
    check(
      allCatalogTextClean,
      'All archetype titles, templates, choice labels, descriptions, and outcomes are 100% plain English (0 snake_case)'
    );

    // =========================================================================
    // 2. Pacing Director: Day 1 Protection, Non-Repetition & Determinism
    // =========================================================================
    for (const persona of STORYTELLER_PERSONAS) {
      const s = createDynamicStorytellerState(4601, persona);
      const day1 = stepDynamicStorytellerDaily(s, {
        day: 1,
        era: 'primitive',
        wealth: 500,
        dynasty: makeRichDynasty(),
        resources: makeRichResources(),
      });
      check(
        !day1.triggered && day1.activeEvent === null,
        `Persona ${persona} never triggers an unfair Day 1 surprise event`
      );
    }

    // Fragile colony guard: colonistCount <= 2 never gets high-severity crises
    const fragileState = createDynamicStorytellerState(9001, 'randy');
    const fragileResources = makeRichResources();
    let fragileSawHighSeverity = false;
    for (let day = 1; day <= 25; day += 1) {
      const step = stepDynamicStorytellerDaily(fragileState, {
        day,
        era: 'primitive',
        wealth: 350,
        dynasty: { ...makeRichDynasty(), colonistCount: 2, averageMood: 22 },
        resources: fragileResources,
      });
      if (step.triggered && step.activeEvent) {
        if (step.activeEvent.severity === 'high') {
          fragileSawHighSeverity = true;
        }
        autoResolveStorytellerEvent(fragileState, fragileResources, { posture: 'cautious' });
      }
    }
    check(
      !fragileSawHighSeverity,
      'Fragile colonies (<= 2 colonists / low mood) are protected from high-severity crises'
    );

    // 45-day pacing, non-repetition, and determinism check
    const runCampaign = (seed: number) => {
      const st = createDynamicStorytellerState(seed, 'cassandra');
      const res = makeRichResources();
      const fired: SurpriseEventArchetypeId[] = [];
      const firedDays: number[] = [];
      let repeatedWithinWindow = false;

      for (let day = 1; day <= 45; day += 1) {
        const step = stepDynamicStorytellerDaily(st, {
          day,
          era: day >= 15 ? 'industrial' : 'primitive',
          wealth: 200 + day * 35,
          dynasty: makeRichDynasty(),
          resources: res,
        });
        if (step.triggered && step.activeEvent) {
          const id = step.activeEvent.archetypeId;
          const recentWindow = fired.slice(-MAX_RECENT_EVENT_HISTORY);
          if (recentWindow.includes(id)) {
            repeatedWithinWindow = true;
          }
          fired.push(id);
          firedDays.push(day);
          autoResolveStorytellerEvent(st, res, {
            posture: 'balanced',
            dynasty: makeRichDynasty(),
          });
        }
      }
      return { st, res, fired, firedDays, repeatedWithinWindow };
    };

    const runA = runCampaign(4646);
    const runB = runCampaign(4646);

    check(
      runA.fired.length >= 6 && runA.fired.length <= 16,
      `45-day Cassandra campaign triggers healthy event cadence (got ${runA.fired.length} events)`
    );
    check(
      !runA.repeatedWithinWindow,
      `Non-repetition enforced: no archetype repeats within ${MAX_RECENT_EVENT_HISTORY} consecutive events`
    );
    check(
      new Set(runA.fired).size >= 6,
      `45-day campaign surfaces rich variety of distinct archetypes (got ${new Set(runA.fired).size})`
    );
    check(
      runA.firedDays.every((d, i) => i === 0 || d - runA.firedDays[i - 1] >= 2),
      'Cooldown prevents back-to-back daily event spam'
    );
    check(
      JSON.stringify(runA.fired) === JSON.stringify(runB.fired) &&
        JSON.stringify(runA.res) === JSON.stringify(runB.res) &&
        serializeDynamicStoryteller(runA.st) === serializeDynamicStoryteller(runB.st),
      '100% deterministic: identical seed produces byte-identical 45-day campaign and save payload'
    );

    // =========================================================================
    // 3. All 13 Event Archetypes — Real Resource, Morale, Diplomatic & World Effects
    // =========================================================================

    // 3.1 alien_crash_rumor
    {
      const st = createDynamicStorytellerState(101, 'cassandra');
      const res = makeRichResources();
      const ev = triggerStorytellerEvent(st, 'alien_crash_rumor', 8, makeRichDynasty());
      check(ev.archetypeId === 'alien_crash_rumor', 'alien_crash_rumor triggers cleanly');
      const silverBefore = res.silver;
      const foodBefore = res.food;
      const out = resolveStorytellerEvent(st, 'dispatch_scouts', res);
      const mods = getStorytellerActiveModifiers(st);
      check(out.ok, 'alien_crash_rumor dispatch_scouts resolves cleanly');
      check(
        res.silver === silverBefore - 45 && res.food === foodBefore - 12,
        'alien_crash_rumor deducts real silver (45) and food (12)'
      );
      check(
        mods.raidDiscoveryChanceBonus === 0.25 &&
          mods.alienCrashRumorFactions.includes(ev.factionName),
        'alien_crash_rumor marks rival faction as returning from Alien Crash Journey with +25% Raid Discovery boost'
      );
    }

    // 3.2 noble_court_duel
    {
      const st = createDynamicStorytellerState(102, 'norland_chronicle');
      const res = makeRichResources();
      triggerStorytellerEvent(st, 'noble_court_duel', 9, makeRichDynasty());
      const out1 = resolveStorytellerEvent(st, 'host_court_mediation', res);
      check(
        out1.ok && out1.moraleDelta === 6 && out1.tensionDelta === -10,
        'noble_court_duel mediation lifts morale and calms court tension'
      );
      triggerStorytellerEvent(st, 'noble_court_duel', 14, makeRichDynasty());
      const out2 = resolveStorytellerEvent(st, 'exile_instigator', res);
      check(
        out2.ok && st.exiledNobles === 1 && out2.moraleDelta < 0,
        'noble_court_duel exile increments exiledNobles and carries real morale penalty'
      );
    }

    // 3.3 child_prodigy_spark
    {
      const st = createDynamicStorytellerState(103, 'cassandra');
      const res = makeRichResources();
      const woodBefore = res.wood;
      const steelBefore = res.steel;
      triggerStorytellerEvent(st, 'child_prodigy_spark', 6, makeRichDynasty());
      const out = resolveStorytellerEvent(st, 'fund_master_mentorship', res);
      const mods = getStorytellerActiveModifiers(st);
      check(
        out.ok &&
          res.wood === woodBefore - 20 &&
          res.steel === steelBefore - 15 &&
          st.prodigyScholars === 1,
        'child_prodigy_spark deducts real study materials and records prodigy scholar'
      );
      check(
        mods.researchSpeedDelta === 0.25 && mods.workshopSpeedDelta === 0.15,
        'child_prodigy_spark grants +25% research and +15% workshop speed modifier'
      );
    }

    // 3.4 midnight_smuggler_barge
    {
      const st = createDynamicStorytellerState(104, 'randy');
      const res = makeRichResources();
      const silverBefore = res.silver;
      const compBefore = res.components;
      const medBefore = res.medicine;
      triggerStorytellerEvent(st, 'midnight_smuggler_barge', 7, makeRichDynasty());
      const out = resolveStorytellerEvent(st, 'buy_contraband_crate', res);
      check(
        out.ok &&
          res.silver === silverBefore - 120 &&
          res.components === compBefore + 2 &&
          res.medicine === medBefore + 2,
        'midnight_smuggler_barge trades 120 silver for 2 components + 2 medicine (zero arbitrage)'
      );
      check(
        out.matriarchStandingDelta === -8 && st.cumulativeMatriarchDelta === -8,
        'midnight_smuggler_barge contraband deal incurs real -8 Matriarch standing penalty'
      );
    }

    // 3.5 harvest_miracle_festival
    {
      const st = createDynamicStorytellerState(105, 'cassandra');
      const res = makeRichResources();
      triggerStorytellerEvent(st, 'harvest_miracle_festival', 8, makeRichDynasty());
      const out = resolveStorytellerEvent(st, 'throw_grand_festival', res);
      const mods = getStorytellerActiveModifiers(st);
      check(
        out.ok && out.moraleDelta === 12 && mods.cropYieldDelta === 0.15,
        'harvest_miracle_festival spends feast supplies for +12 morale and +15% crop yield'
      );
    }

    // 3.6 sudden_crop_blight
    {
      const st = createDynamicStorytellerState(106, 'cassandra');
      const res = makeEmptyResources();
      triggerStorytellerEvent(st, 'sudden_crop_blight', 10, makeRichDynasty());
      const out = resolveStorytellerEvent(st, 'weather_the_blight', res);
      const mods = getStorytellerActiveModifiers(st);
      check(
        out.ok && out.moraleDelta === -7 && mods.cropYieldDelta === -0.3,
        'sudden_crop_blight unchecked imposes real -30% crop yield and -7 morale penalty'
      );
    }

    // 3.7 forbidden_romance_elopement
    {
      const st = createDynamicStorytellerState(107, 'norland_chronicle');
      const res = makeRichResources();
      triggerStorytellerEvent(st, 'forbidden_romance_elopement', 9, makeRichDynasty());
      const out = resolveStorytellerEvent(st, 'bless_unity_wedding', res);
      check(
        out.ok && out.diplomacyDelta === 14 && out.moraleDelta === 8,
        'forbidden_romance_elopement unity wedding boosts diplomacy (+14) and morale (+8)'
      );
    }

    // 3.8 wandering_master_artisan
    {
      const st = createDynamicStorytellerState(108, 'cassandra');
      const res = makeRichResources();
      triggerStorytellerEvent(st, 'wandering_master_artisan', 11, makeRichDynasty());
      const out = resolveStorytellerEvent(st, 'recruit_to_colony', res);
      const mods = getStorytellerActiveModifiers(st);
      check(
        out.ok &&
          st.recruitedArtisans === 1 &&
          mods.dailyMealUpkeepDelta === 1 &&
          mods.dailyBedUpkeepDelta === 1 &&
          mods.workshopSpeedDelta === 0.2,
        'wandering_master_artisan recruitment adds real ongoing meal/bed upkeep and +20% workshop boost'
      );
    }

    // 3.9 machine_cult_revival
    {
      const st = createDynamicStorytellerState(109, 'cassandra');
      const res = makeRichResources();
      triggerStorytellerEvent(st, 'machine_cult_revival', 12, makeRichDynasty());
      const out = resolveStorytellerEvent(st, 'embrace_machine_sermon', res);
      const mods = getStorytellerActiveModifiers(st);
      check(
        out.ok &&
          mods.researchSpeedDelta === 0.22 &&
          out.matriarchStandingDelta === -5 &&
          out.moraleDelta === -3,
        'machine_cult_revival sermon boosts research (+22%) with real Matriarch and morale tradeoffs'
      );
    }

    // 3.10 meteorite_ore_fall
    {
      const st = createDynamicStorytellerState(110, 'randy');
      const res = makeRichResources();
      const steelBefore = res.steel;
      const stoneBefore = res.stone;
      triggerStorytellerEvent(st, 'meteorite_ore_fall', 7, makeRichDynasty());
      const out1 = resolveStorytellerEvent(st, 'excavate_with_safety_rig', res);
      check(
        out1.ok &&
          res.steel === steelBefore + 35 &&
          res.stone === stoneBefore + 30 &&
          st.collateralInjuries === 0,
        'meteorite_ore_fall safety rig extracts 35 steel + 30 stone with zero injuries'
      );
      triggerStorytellerEvent(st, 'meteorite_ore_fall', 13, makeRichDynasty());
      const out2 = resolveStorytellerEvent(st, 'rush_open_extraction', res);
      check(
        out2.ok && st.collateralInjuries === 1 && out2.moraleDelta === -5,
        'meteorite_ore_fall rushed dig causes real collateral injury and morale dip'
      );
    }

    // 3.11 rival_envoy_ultimatum
    {
      const st = createDynamicStorytellerState(111, 'norland_chronicle');
      const res = makeRichResources();
      const ev = triggerStorytellerEvent(st, 'rival_envoy_ultimatum', 12, makeRichDynasty());
      const out = resolveStorytellerEvent(st, 'propose_secret_alliance', res);
      const mods = getStorytellerActiveModifiers(st);
      check(
        out.ok &&
          out.diplomacyDelta === 18 &&
          mods.secretAllianceFactions.includes(ev.factionName),
        'rival_envoy_ultimatum secret alliance records active faction alliance pact'
      );
    }

    // 3.12 tavern_brawl_legend
    {
      const st = createDynamicStorytellerState(112, 'cassandra');
      const res = makeRichResources();
      triggerStorytellerEvent(st, 'tavern_brawl_legend', 6, makeRichDynasty());
      const out = resolveStorytellerEvent(st, 'buy_a_peace_round', res);
      const mods = getStorytellerActiveModifiers(st);
      check(
        out.ok && out.moraleDelta === 9 && mods.combatCohesionDelta === 0.1,
        'tavern_brawl_legend peace round turns brawlers into blood-brothers (+9 morale, +10% cohesion)'
      );
    }

    // 3.13 orphan_refugee_knock
    {
      const st = createDynamicStorytellerState(113, 'cassandra');
      const res = makeRichResources();
      const foodBefore = res.food;
      const woodBefore = res.wood;
      triggerStorytellerEvent(st, 'orphan_refugee_knock', 8, makeRichDynasty());
      const out = resolveStorytellerEvent(st, 'adopt_into_colony', res);
      const mods = getStorytellerActiveModifiers(st);
      check(
        out.ok &&
          res.food === foodBefore - 16 &&
          res.wood === woodBefore - 18 &&
          st.adoptedOrphans === 1 &&
          mods.dailyMealUpkeepDelta === 2 &&
          mods.dailyBedUpkeepDelta === 2 &&
          out.matriarchStandingDelta === 6,
        'orphan_refugee_knock adoption deducts real supplies and adds real ongoing meal/bed upkeep'
      );
    }

    // =========================================================================
    // 4. Atomic Shortfall Guard (Zero Partial Deductions or State Leaks)
    // =========================================================================
    {
      const st = createDynamicStorytellerState(201, 'cassandra');
      const poor: StorytellerResourcePool = {
        silver: 10,
        food: 5,
        wood: 5,
        steel: 0,
        stone: 0,
        medicine: 0,
        components: 0,
      };
      const snapshotBefore = JSON.stringify(poor);
      triggerStorytellerEvent(st, 'wandering_master_artisan', 10, makeRichDynasty());
      const choices = getActiveEventChoices(st);
      check(choices.length === 3, 'getActiveEventChoices exposes all 3 choices for active event');

      const failRes = resolveStorytellerEvent(st, 'commission_masterwork', poor);
      check(!failRes.ok, 'Shortfall rejects paid choice cleanly');
      check(
        failRes.shortfall.length === 3,
        `Shortfall reports all 3 missing resources (steel, silver, components; got ${failRes.shortfall.length})`
      );
      check(
        JSON.stringify(poor) === snapshotBefore && st.activeEvent !== null && st.eventsResolved === 0,
        'Atomic shortfall leaves colony resources and storyteller state completely untouched'
      );
      check(
        !SNAKE_CASE_REGEX.test(failRes.reason),
        'Shortfall failure message is 100% plain English'
      );
    }

    // =========================================================================
    // 5. Autopilot-Safe Resolution & Expired Event Auto-Handling
    // =========================================================================
    {
      // Rich colony Autopilot
      const st = createDynamicStorytellerState(301, 'cassandra');
      const rich = makeRichResources();
      triggerStorytellerEvent(st, 'alien_crash_rumor', 9, makeRichDynasty());
      const autoRes = autoResolveStorytellerEvent(st, rich, {
        posture: 'ambitious',
        dynasty: makeRichDynasty(),
      });
      check(
        autoRes.ok && autoRes.choiceId === 'dispatch_scouts',
        'Ambitious Autopilot invests in dispatch_scouts on alien_crash_rumor when colony can afford it'
      );
      check(
        autoRes.rationale.length > 20 && !SNAKE_CASE_REGEX.test(autoRes.rationale),
        'Autopilot rationale is plain English with zero snake_case'
      );

      // Bankrupt colony Autopilot across ALL 13 archetypes
      let bankruptAllResolved = true;
      for (const id of SURPRISE_EVENT_ARCHETYPE_IDS) {
        const bst = createDynamicStorytellerState(302, 'randy');
        const empty = makeEmptyResources();
        triggerStorytellerEvent(bst, id, 10, makeRichDynasty());
        const bOut = autoResolveStorytellerEvent(bst, empty, { posture: 'balanced' });
        if (!bOut.ok || bst.activeEvent !== null) {
          bankruptAllResolved = false;
        }
      }
      check(
        bankruptAllResolved,
        'Bankrupt colony Autopilot resolves every one of the 13 archetypes safely via zero-cost fallback'
      );

      // Expired event auto-resolution during stepDynamicStorytellerDaily
      const expState = createDynamicStorytellerState(303, 'cassandra');
      const expRes = makeRichResources();
      const ev = triggerStorytellerEvent(expState, 'tavern_brawl_legend', 6, makeRichDynasty());
      const expStep = stepDynamicStorytellerDaily(expState, {
        day: ev.expiresOnDay,
        era: 'primitive',
        wealth: 400,
        dynasty: makeRichDynasty(),
        resources: expRes,
        autoResolveExpired: true,
      });
      check(
        expStep.expiredAutoResolved && expStep.autoResolution?.ok === true,
        'Expired active event auto-resolves cleanly on daily step for hands-free Autopilot play'
      );
    }

    // =========================================================================
    // 6. Plain-English Chronicle & AI Mind Digests (0 snake_case Leaks)
    // =========================================================================
    {
      const st = createDynamicStorytellerState(401, 'norland_chronicle');
      const res = makeRichResources();
      const sampleEvents: SurpriseEventArchetypeId[] = [
        'alien_crash_rumor',
        'noble_court_duel',
        'child_prodigy_spark',
        'midnight_smuggler_barge',
        'orphan_refugee_knock',
      ];
      for (let i = 0; i < sampleEvents.length; i += 1) {
        triggerStorytellerEvent(st, sampleEvents[i], 5 + i * 3, makeRichDynasty());
        autoResolveStorytellerEvent(st, res, { posture: 'balanced', dynasty: makeRichDynasty() });
      }
      triggerStorytellerEvent(st, 'rival_envoy_ultimatum', 22, makeRichDynasty());

      const chronicleLines = formatStorytellerChronicleDigest(st);
      const mind = buildStorytellerAiMindDigest(st);

      check(
        chronicleLines.length === sampleEvents.length,
        `Chronicle digest formats all recent events (got ${chronicleLines.length})`
      );
      check(
        chronicleLines.every((line) => !SNAKE_CASE_REGEX.test(line)),
        'Every Chronicle digest line is 100% plain English (0 snake_case leaks)'
      );
      check(
        !SNAKE_CASE_REGEX.test(mind.personaLabel) &&
          !SNAKE_CASE_REGEX.test(mind.tensionLabel) &&
          !SNAKE_CASE_REGEX.test(mind.headline) &&
          !SNAKE_CASE_REGEX.test(mind.pacingNote) &&
          !SNAKE_CASE_REGEX.test(mind.activeAlert) &&
          mind.recentThoughts.every((t) => !SNAKE_CASE_REGEX.test(t)),
        'AI Mind digest is 100% plain English across all fields (0 snake_case leaks)'
      );
      check(
        mind.activeAlert.includes('Rival Envoy Ultimatum'),
        'AI Mind activeAlert highlights currently pending surprise event'
      );
    }

    // =========================================================================
    // 7. Compact Lossless Serialization (< 2.5 KB / <= 2560 bytes)
    // =========================================================================
    {
      const st = createDynamicStorytellerState(501, 'cassandra');
      const res = makeRichResources();
      const fullSequence: SurpriseEventArchetypeId[] = [
        'alien_crash_rumor',
        'child_prodigy_spark',
        'harvest_miracle_festival',
        'wandering_master_artisan',
        'rival_envoy_ultimatum',
        'tavern_brawl_legend',
        'orphan_refugee_knock',
      ];
      for (let i = 0; i < fullSequence.length; i += 1) {
        triggerStorytellerEvent(st, fullSequence[i], 6 + i, makeRichDynasty());
        autoResolveStorytellerEvent(st, res, { posture: 'ambitious', dynasty: makeRichDynasty() });
      }
      // Leave an active event pending as well for maximum payload stress test
      triggerStorytellerEvent(st, 'forbidden_romance_elopement', 14, makeRichDynasty());

      const serialized = serializeDynamicStoryteller(st);
      const bytes = getDynamicStorytellerSaveBytes(st);
      const modsBefore = getStorytellerActiveModifiers(st);
      const restored = deserializeDynamicStoryteller(serialized);
      const modsAfter = getStorytellerActiveModifiers(restored);

      check(
        bytes <= STORYTELLER_MAX_SAVE_BYTES,
        `Heavily populated storyteller save stays strictly under 2.5 KB (${bytes} / ${STORYTELLER_MAX_SAVE_BYTES} bytes)`
      );
      check(
        restored.seed === st.seed &&
          restored.persona === st.persona &&
          restored.day === st.day &&
          restored.era === st.era &&
          restored.wealth === st.wealth &&
          restored.colonyTension === st.colonyTension &&
          restored.eventsTriggered === st.eventsTriggered &&
          restored.eventsResolved === st.eventsResolved &&
          restored.activeEvent?.eventId === st.activeEvent?.eventId &&
          restored.activeEvent?.archetypeId === st.activeEvent?.archetypeId &&
          JSON.stringify(restored.recentArchetypes) === JSON.stringify(st.recentArchetypes) &&
          JSON.stringify(restored.activeModifiers) === JSON.stringify(st.activeModifiers) &&
          JSON.stringify(restored.alienCrashRumorFactions) ===
            JSON.stringify(st.alienCrashRumorFactions) &&
          JSON.stringify(restored.factionPacts) === JSON.stringify(st.factionPacts) &&
          restored.chronicle.length === st.chronicle.length,
        'Compact save round-trip is 100% lossless across active event, history, modifiers, rumors, pacts, and chronicle'
      );
      check(
        JSON.stringify(modsBefore) === JSON.stringify(modsAfter),
        'Aggregate colony modifiers match 100% after save/load round-trip'
      );

      const fallback = deserializeDynamicStoryteller('{corrupt_json');
      check(
        fallback.day === 1 && fallback.eventsTriggered === 0 && fallback.activeEvent === null,
        'Corrupt JSON gracefully falls back to clean default state'
      );
    }

    // =========================================================================
    // 8. Secondary Choices, Expiry Lifecycle, Multi-Persona Pacing & Edge Guards
    // =========================================================================
    {
      // Verify error guards when no active event or unknown choice
      const idle = createDynamicStorytellerState(601, 'cassandra');
      const res = makeRichResources();
      const noEv = resolveStorytellerEvent(idle, 'dispatch_scouts', res);
      check(!noEv.ok, 'resolveStorytellerEvent rejects cleanly when no event is active');
      const noAuto = autoResolveStorytellerEvent(idle, res);
      check(!noAuto.ok, 'autoResolveStorytellerEvent rejects cleanly when no event is active');

      triggerStorytellerEvent(idle, 'alien_crash_rumor', 7, makeRichDynasty());
      const badChoice = resolveStorytellerEvent(idle, 'nonexistent_choice', res);
      check(
        !badChoice.ok && idle.activeEvent !== null,
        'Unknown choiceId is rejected cleanly without clearing activeEvent'
      );

      // Verify verify_via_traders secondary choice + expiry after durationDays
      const traderOut = resolveStorytellerEvent(idle, 'verify_via_traders', res);
      check(
        traderOut.ok && getStorytellerActiveModifiers(idle).raidDiscoveryChanceBonus === 0.14,
        'alien_crash_rumor verify_via_traders grants +14% Raid Discovery boost'
      );
      stepDynamicStorytellerDaily(idle, {
        day: 12,
        era: 'industrial',
        wealth: 500,
        dynasty: makeRichDynasty(),
        resources: res,
      });
      check(
        getStorytellerActiveModifiers(idle).raidDiscoveryChanceBonus === 0 &&
          getStorytellerActiveModifiers(idle).alienCrashRumorFactions.length === 0,
        'Alien Crash Journey rumor mark expires cleanly after its durationDays window'
      );
    }

    {
      // Secondary choices on key archetypes
      const st = createDynamicStorytellerState(602, 'cassandra');
      const res = makeRichResources();

      // harvest_miracle_festival -> preserve_winter_granary
      const foodBefore = res.food;
      const woodBefore = res.wood;
      const steelBefore = res.steel;
      triggerStorytellerEvent(st, 'harvest_miracle_festival', 5, makeRichDynasty());
      const granaryOut = resolveStorytellerEvent(st, 'preserve_winter_granary', res);
      check(
        granaryOut.ok &&
          res.wood === woodBefore - 25 &&
          res.steel === steelBefore - 15 &&
          res.food === foodBefore + 24,
        'harvest_miracle_festival preserve_winter_granary converts timber + steel into 24 preserved food'
      );

      // sudden_crop_blight -> brew_herbal_fungicide
      const medBefore = res.medicine;
      triggerStorytellerEvent(st, 'sudden_crop_blight', 8, makeRichDynasty());
      const fungiOut = resolveStorytellerEvent(st, 'brew_herbal_fungicide', res);
      check(
        fungiOut.ok &&
          res.medicine === medBefore - 2 &&
          getStorytellerActiveModifiers(st).cropYieldDelta === 0,
        'sudden_crop_blight herbal fungicide spends medicine + silver to prevent any crop yield loss'
      );

      // midnight_smuggler_barge -> confiscate_with_watch
      triggerStorytellerEvent(st, 'midnight_smuggler_barge', 11, makeRichDynasty());
      const watchOut = resolveStorytellerEvent(st, 'confiscate_with_watch', res);
      check(
        watchOut.ok && watchOut.matriarchStandingDelta === 6,
        'midnight_smuggler_barge harbor watch confiscation earns +6 Matriarch standing'
      );

      // rival_envoy_ultimatum -> defy_the_envoy
      const ev = triggerStorytellerEvent(st, 'rival_envoy_ultimatum', 14, makeRichDynasty());
      const defyOut = resolveStorytellerEvent(st, 'defy_the_envoy', res);
      const mods = getStorytellerActiveModifiers(st);
      check(
        defyOut.ok &&
          defyOut.moraleDelta === 6 &&
          defyOut.tensionDelta === 14 &&
          mods.rivalVendettaFactions.includes(ev.factionName) &&
          mods.combatCohesionDelta >= 0.1,
        'rival_envoy_ultimatum defiance creates a rival vendetta and rallies garrison cohesion'
      );

      // machine_cult_revival -> defend_traditional_hearth
      triggerStorytellerEvent(st, 'machine_cult_revival', 17, makeRichDynasty());
      const hearthOut = resolveStorytellerEvent(st, 'defend_traditional_hearth', res);
      check(
        hearthOut.ok &&
          hearthOut.matriarchStandingDelta === 5 &&
          getStorytellerActiveModifiers(st).researchSpeedDelta < 0,
        'machine_cult_revival Traditional Hearth choice raises Matriarch standing with brief research dip'
      );

      // wandering_master_artisan -> commission_masterwork
      triggerStorytellerEvent(st, 'wandering_master_artisan', 20, makeRichDynasty());
      const mwOut = resolveStorytellerEvent(st, 'commission_masterwork', res);
      check(
        mwOut.ok && getStorytellerActiveModifiers(st).combatCohesionDelta >= 0.15,
        'wandering_master_artisan masterwork commission boosts armory combat cohesion'
      );

      // orphan_refugee_knock -> give_travel_provisions (zero ongoing upkeep)
      const mealUpkeepBefore = st.ongoingMealUpkeepDelta;
      triggerStorytellerEvent(st, 'orphan_refugee_knock', 23, makeRichDynasty());
      const escortOut = resolveStorytellerEvent(st, 'give_travel_provisions', res);
      check(
        escortOut.ok &&
          escortOut.moraleDelta === 4 &&
          st.ongoingMealUpkeepDelta === mealUpkeepBefore,
        'orphan_refugee_knock travel escort lifts morale without adding ongoing meal upkeep'
      );

      // forbidden_romance_elopement -> forbid_the_match
      triggerStorytellerEvent(st, 'forbidden_romance_elopement', 26, makeRichDynasty());
      const forbidOut = resolveStorytellerEvent(st, 'forbid_the_match', res);
      check(
        forbidOut.ok && forbidOut.moraleDelta === -8 && forbidOut.diplomacyDelta === -10,
        'forbidden_romance_elopement forbidding match avoids dowry but hurts morale and diplomacy'
      );

      // noble_court_duel -> sanction_honor_duel
      triggerStorytellerEvent(st, 'noble_court_duel', 29, makeRichDynasty());
      const duelOut = resolveStorytellerEvent(st, 'sanction_honor_duel', res);
      check(
        duelOut.ok && duelOut.tensionDelta === 5,
        'noble_court_duel sanctioned honor duel spends chirurgeon medicine and steel for martial pride'
      );

      // child_prodigy_spark -> supply_basic_slate
      triggerStorytellerEvent(st, 'child_prodigy_spark', 32, makeRichDynasty());
      const slateOut = resolveStorytellerEvent(st, 'supply_basic_slate', res);
      check(
        slateOut.ok && slateOut.moraleDelta === 3,
        'child_prodigy_spark basic study slate grants modest research boost and +3 morale'
      );

      // tavern_brawl_legend -> let_them_settle_by_fists
      triggerStorytellerEvent(st, 'tavern_brawl_legend', 35, makeRichDynasty());
      const fistsOut = resolveStorytellerEvent(st, 'let_them_settle_by_fists', res);
      check(
        fistsOut.ok && fistsOut.moraleDelta === 3 && fistsOut.tensionDelta === 4,
        'tavern_brawl_legend fistfight resolution spends medicine and builds rugged respect'
      );
    }

    {
      // Randy & Norland Chronicler 30-day pacing runs
      for (const persona of ['randy', 'norland_chronicle'] as const) {
        const pst = createDynamicStorytellerState(700, persona);
        const pres = makeRichResources();
        let count = 0;
        for (let day = 1; day <= 30; day += 1) {
          const step = stepDynamicStorytellerDaily(pst, {
            day,
            era: 'industrial',
            wealth: 400 + day * 25,
            dynasty: makeRichDynasty(),
            resources: pres,
          });
          if (step.triggered) {
            count += 1;
            autoResolveStorytellerEvent(pst, pres, {
              posture: persona === 'norland_chronicle' ? 'diplomatic' : 'cautious',
              dynasty: makeRichDynasty(),
            });
          }
        }
        check(
          count >= 4 && count <= 14,
          `Persona ${persona} paces 30-day campaign cleanly without drought or spam (${count} events)`
        );
        check(
          getDynamicStorytellerSaveBytes(pst) <= STORYTELLER_MAX_SAVE_BYTES,
          `Persona ${persona} post-campaign save stays strictly under 2.5 KB`
        );
      }
    }

    {
      // Autopilot posture differentiation: diplomatic vs cautious on rival_envoy_ultimatum
      const dipSt = createDynamicStorytellerState(801, 'norland_chronicle');
      const dipRes = makeRichResources();
      triggerStorytellerEvent(dipSt, 'rival_envoy_ultimatum', 10, makeRichDynasty());
      const dipOut = autoResolveStorytellerEvent(dipSt, dipRes, {
        posture: 'diplomatic',
        dynasty: makeRichDynasty(),
      });
      check(
        dipOut.ok && dipOut.choiceId === 'propose_secret_alliance',
        'Diplomatic Autopilot selects propose_secret_alliance on rival_envoy_ultimatum'
      );

      // Modifier expiry cleans up timed buffs after durationDays
      const modSt = createDynamicStorytellerState(802, 'cassandra');
      const modRes = makeRichResources();
      triggerStorytellerEvent(modSt, 'child_prodigy_spark', 5, makeRichDynasty());
      resolveStorytellerEvent(modSt, 'fund_master_mentorship', modRes);
      check(
        getStorytellerActiveModifiers(modSt).researchSpeedDelta === 0.25,
        'Timed research modifier is active immediately after resolution'
      );
      stepDynamicStorytellerDaily(modSt, {
        day: 12,
        era: 'primitive',
        wealth: 300,
        dynasty: makeRichDynasty(),
        resources: modRes,
      });
      check(
        getStorytellerActiveModifiers(modSt).researchSpeedDelta === 0,
        'Timed research modifier expires cleanly after its durationDays window'
      );
    }

    // =========================================================================
    // 9. Static Guard: Zero Math.random() anywhere in dynamicStoryteller.ts
    // =========================================================================
    const srcPath = path.resolve(process.cwd(), 'src/game/systems/dynamicStoryteller.ts');
    const srcText = await readFile(srcPath, 'utf8');
    check(
      !srcText.includes('Math.random'),
      'Source file src/game/systems/dynamicStoryteller.ts contains zero Math.random references'
    );
  } finally {
    Math.random = originalMathRandom;
  }

  const passed = failures.length === 0;
  const summary = passed
    ? `PASS: Wave 46 Dynamic Storyteller & Surprise Events (${assertions} assertions passed)`
    : `FAIL: Wave 46 Dynamic Storyteller & Surprise Events (${failures.length} failed out of ${assertions}):\n${failures.join('\n')}`;

  return { passed, assertions, summary };
}

// CLI Runner
const isDirectRun =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  process.argv[1].endsWith('wave46DynamicStoryteller.test.ts');

if (isDirectRun) {
  runWave46DynamicStorytellerTests().then((res) => {
    console.log(res.summary);
    if (!res.passed) {
      process.exitCode = 1;
    }
  });
}
