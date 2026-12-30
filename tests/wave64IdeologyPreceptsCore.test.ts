import fs from 'node:fs';
import path from 'node:path';
import {
  COLLECTIVIST_WORK_DRIVE_BONUS,
  ENEMY_STRENGTH_MULTIPLIER,
  FLESH_PURITY_BIONIC_MOOD_PENALTY,
  FLESH_PURITY_NATURAL_MOOD_BONUS,
  IDEOLOGY_MEME_CATALOG,
  IDEOLOGY_MEME_IDS,
  IDEOLOGY_SAVE_MAX_BYTES,
  MAX_ACTIVE_MEMES,
  MAX_COLONIST_ID_LEN,
  MAX_TRACKED_COLONISTS,
  MORAL_CONVERSION_COOLDOWN_DAYS,
  POST_CONVERSION_INITIAL_CERTAINTY_PCT,
  PRECEPT_CATALOG,
  PRECEPT_IDS,
  RAIDER_PEACEFUL_MOOD_PENALTY,
  RAIDER_PEACEFUL_RESTLESS_DAYS,
  REFORM_DEVELOPMENT_POINT_COST,
  RELIC_CLUE_SOURCE_LABELS,
  RELIC_CLUE_SOURCES,
  RELIC_CLUES_REQUIRED,
  RELIC_PILGRIMAGE_GOODWILL_BONUS,
  RELIC_RECOVERY_DEV_POINTS,
  RELIC_RITUAL_QUALITY_BONUS_PCT,
  RELIC_STATUS_LABELS,
  RELIC_STATUSES,
  RITUAL_CATALOG,
  RITUAL_COOLDOWN_DAYS,
  RITUAL_IDS,
  RITUAL_OUTCOME_CATALOG,
  RITUAL_OUTCOME_TIERS,
  ROOM_IMPRESSIVENESS_LABELS,
  ROOM_IMPRESSIVENESS_TIERS,
  SACRED_RELIC_CATALOG,
  SACRED_RELIC_IDS,
  TREE_CONNECTION_MASS_CUT_PENALTY,
  VOID_WORSHIP_RESEARCH_BONUS,
  advanceRelicInvestigation,
  assignMoralGuide,
  calculateRitualQuality,
  computeIdeologyTradeQuote,
  configureAltarSanctuary,
  configureColonyCreed,
  createIdeologyPreceptsState,
  depositFestivalResources,
  derivePreceptsFromMemes,
  deserializeIdeologyPreceptsFromSave,
  enshrineSacredRelic,
  evaluateColonistPreceptModifiers,
  getEnshrinedRelicBonuses,
  getIdeologyPreceptsDigest,
  getIdeologyPreceptsSaveBytes,
  getMoralConversionCooldownRemainingDays,
  getRitualCooldownRemainingDays,
  performIdeologyRitual,
  performMoralConversion,
  recordColonyIdeologyEvent,
  recoverSacredRelic,
  reformColonyCreed,
  registerIdeologyColonist,
  sanitizeId,
  sanitizePlainEnglishLabel,
  serializeIdeologyPreceptsForSave,
  stepIdeologyPreceptsDaily,
  validateMemeSelection,
  type IdeologyMemeId,
  type RimworldIdeologyPreceptsState,
} from '../src/game/systems/rimworldIdeologyPrecepts';

const SNAKE_CASE_REGEX = /\b[a-z]+_[a-z0-9_]+\b/;

export function runWave64IdeologyPreceptsCoreTests(): {
  passed: boolean;
  assertions: number;
  summary: string;
} {
  let assertions = 0;
  const failures: string[] = [];
  let heavyBytes = 0;
  let maxCapBytes = 0;

  const check = (cond: boolean, message: string): void => {
    assertions += 1;
    if (!cond) {
      failures.push(message);
    }
  };

  // Poison Math.random for the full test run to prove 100% deterministic execution
  const originalRandom = Math.random;
  Math.random = () => {
    throw new Error('Forbidden Math.random() called inside deterministic RimWorld Ideology Precepts core');
  };

  const collectedUserFacingStrings: string[] = [];
  const collectText = (...texts: (string | null | undefined)[]): void => {
    for (const t of texts) {
      if (typeof t === 'string' && t.length > 0) {
        collectedUserFacingStrings.push(t);
      }
    }
  };

  try {
    // ========================================================================
    // 1. Catalogs, Constants & Structural Invariants
    // ========================================================================
    check(IDEOLOGY_MEME_IDS.length === 8, `Expected 8 RimWorld Memes, got ${IDEOLOGY_MEME_IDS.length}`);
    check(PRECEPT_IDS.length === 12, `Expected 12 concrete Precepts, got ${PRECEPT_IDS.length}`);
    check(RITUAL_IDS.length === 5, `Expected 5 Ideology Rituals, got ${RITUAL_IDS.length}`);
    check(RITUAL_OUTCOME_TIERS.length === 4, `Expected 4 Ritual Outcome tiers, got ${RITUAL_OUTCOME_TIERS.length}`);
    check(SACRED_RELIC_IDS.length === 3, `Expected 3 Sacred Relics, got ${SACRED_RELIC_IDS.length}`);
    check(ROOM_IMPRESSIVENESS_TIERS.length === 7, `Expected 7 Room Impressiveness tiers, got ${ROOM_IMPRESSIVENESS_TIERS.length}`);
    check(MAX_ACTIVE_MEMES === 3, `Max active memes must be 3, got ${MAX_ACTIVE_MEMES}`);
    check(MAX_COLONIST_ID_LEN === 32, `Colonist ID length cap must be 32 chars, got ${MAX_COLONIST_ID_LEN}`);
    check(IDEOLOGY_SAVE_MAX_BYTES === 2560, `Save max bytes must be 2560 (<2.5KB), got ${IDEOLOGY_SAVE_MAX_BYTES}`);
    check(MORAL_CONVERSION_COOLDOWN_DAYS === 3, `Moral conversion cooldown must be 3 days, got ${MORAL_CONVERSION_COOLDOWN_DAYS}`);
    check(RITUAL_COOLDOWN_DAYS === 6, `Ritual cooldown must be 6 days, got ${RITUAL_COOLDOWN_DAYS}`);
    check(RELIC_CLUES_REQUIRED === 3, `Relic hunt must require 3 clues, got ${RELIC_CLUES_REQUIRED}`);
    check(ENEMY_STRENGTH_MULTIPLIER === 1.0, `Zero enemy nerf invariant must keep multiplier 1.0, got ${ENEMY_STRENGTH_MULTIPLIER}`);

    // Exact authentic constants from specification
    check(
      FLESH_PURITY_BIONIC_MOOD_PENALTY === -8 &&
        FLESH_PURITY_NATURAL_MOOD_BONUS === 5 &&
        RAIDER_PEACEFUL_RESTLESS_DAYS === 12 &&
        RAIDER_PEACEFUL_MOOD_PENALTY === -6 &&
        COLLECTIVIST_WORK_DRIVE_BONUS === 0.12 &&
        TREE_CONNECTION_MASS_CUT_PENALTY === -6 &&
        VOID_WORSHIP_RESEARCH_BONUS === 0.2 &&
        RELIC_RITUAL_QUALITY_BONUS_PCT === 10,
      'Core numeric precept and relic constants must match RimWorld specification exactly'
    );

    check(
      RITUAL_OUTCOME_CATALOG.awful.moodDelta === -5 &&
        RITUAL_OUTCOME_CATALOG.boring.moodDelta === -1 &&
        RITUAL_OUTCOME_CATALOG.fun.moodDelta === 6 &&
        RITUAL_OUTCOME_CATALOG.unforgettable.moodDelta === 12 &&
        RITUAL_OUTCOME_CATALOG.unforgettable.developmentPoints >= 2,
      'Ritual outcome ladder must span Awful (-5) -> Boring (-1) -> Fun (+6) -> Unforgettable (+12 + dev pts)'
    );

    // ========================================================================
    // 2. All 8 Memes, Max-3 Guard, Duplicate Guard & Mutual Exclusion Guards
    // ========================================================================
    const conflictForward = validateMemeSelection(['transhumanist', 'flesh_purity']);
    const conflictReverse = validateMemeSelection(['flesh_purity', 'transhumanist']);
    check(
      !conflictForward.valid && Boolean(conflictForward.reason?.includes('Transhumanist') && conflictForward.reason?.includes('Flesh Purity')),
      'Transhumanist + Flesh Purity must be rejected by mutual exclusion guard'
    );
    check(
      !conflictReverse.valid && Boolean(conflictReverse.reason?.includes('Flesh Purity') && conflictReverse.reason?.includes('Transhumanist')),
      'Flesh Purity + Transhumanist reverse order must also be rejected'
    );
    collectText(conflictForward.reason, conflictReverse.reason);

    const tooManyMemes = validateMemeSelection(['transhumanist', 'raider', 'collectivist', 'tunneler']);
    check(!tooManyMemes.valid && Boolean(tooManyMemes.reason?.includes('3')), 'Selecting 4 memes must be rejected (max 3 active)');
    collectText(tooManyMemes.reason);

    const duplicateMemes = validateMemeSelection(['raider', 'raider']);
    check(!duplicateMemes.valid && Boolean(duplicateMemes.reason?.includes('Duplicate')), 'Duplicate meme selection must be rejected');
    collectText(duplicateMemes.reason);

    // All 8 memes individually valid and derive distinct precept signatures
    for (const memeId of IDEOLOGY_MEME_IDS) {
      const single = validateMemeSelection([memeId]);
      check(single.valid && single.memes[0] === memeId, `Meme ${memeId} must validate cleanly as a standalone meme`);
    }

    const baseState = createIdeologyPreceptsState({ seed: 6404, day: 1 });
    // Reject configuring conflicting memes via configureColonyCreed
    const badCreed = configureColonyCreed(baseState, {
      creedName: 'broken_paradox_creed',
      memes: ['transhumanist', 'flesh_purity'],
    });
    check(!badCreed.result.ok && badCreed.state.creed.memes.includes('collectivist'), 'configureColonyCreed must preserve prior creed on conflict rejection');
    collectText(badCreed.result.reason, badCreed.result.summary);

    // Reject precept override contradicting meme mandate
    const badOverrideFlesh = configureColonyCreed(baseState, {
      creedName: 'Pure Kin',
      memes: ['flesh_purity'],
      preceptOverrides: { bionics_stance: 'approved' },
    });
    check(!badOverrideFlesh.result.ok, 'Flesh Purity must block overriding bionics_stance to approved');
    collectText(badOverrideFlesh.result.reason);

    const badOverrideRaider = configureColonyCreed(baseState, {
      creedName: 'Iron Reavers',
      memes: ['raider'],
      preceptOverrides: { raiding_stance: 'prohibited' },
    });
    check(!badOverrideRaider.result.ok, 'Raider meme must block overriding raiding_stance to prohibited');
    collectText(badOverrideRaider.result.reason);

    const badOverrideTree = configureColonyCreed(baseState, {
      creedName: 'Grove Keepers',
      memes: ['tree_connection'],
      preceptOverrides: { tree_cutting: 'unrestricted' },
    });
    check(!badOverrideTree.result.ok, 'Tree Connection must block overriding tree_cutting to unrestricted');
    collectText(badOverrideTree.result.reason);

    const badOverrideVoid = configureColonyCreed(baseState, {
      creedName: 'Void Seekers',
      memes: ['void_worship'],
      preceptOverrides: { anomaly_study: 'suppress' },
    });
    check(!badOverrideVoid.result.ok, 'Void Worship must block overriding anomaly_study to suppress');
    collectText(badOverrideVoid.result.reason);

    // Accept valid 3-meme creed with compatible custom precept override
    const validTrio = configureColonyCreed(baseState, {
      creedName: 'forge_of_dawn',
      memes: ['transhumanist', 'raider', 'collectivist'],
      preceptOverrides: { charity_stance: 'essential' },
    });
    check(
      validTrio.result.ok &&
        validTrio.state.creed.name === 'Forge Of Dawn' &&
        validTrio.state.creed.memes.length === 3 &&
        validTrio.state.creed.precepts.bionics_stance === 'demanded' &&
        validTrio.state.creed.precepts.raiding_stance === 'required' &&
        validTrio.state.creed.precepts.combat_fervor === 'zealous' &&
        validTrio.state.creed.precepts.charity_stance === 'essential',
      'Valid 3-meme creed must configure cleanly, sanitize name to plain English, and apply valid overrides'
    );
    collectText(validTrio.result.summary);

    // Zero freebies: creed reform blocked without earned Development Points
    const blockedReform = reformColonyCreed(validTrio.state, {
      memes: ['tunneler', 'void_worship'],
    });
    check(
      !blockedReform.result.ok && Boolean(blockedReform.result.reason?.includes(`${REFORM_DEVELOPMENT_POINT_COST} Development Points`)),
      'Creed reform must be rejected when earned Development Points are insufficient'
    );
    collectText(blockedReform.result.reason);

    // ========================================================================
    // 3. All 12 Precepts & All 8 Memes Modifier Evaluation
    // ========================================================================
    // 3a. Transhumanist: loves bionics + neural supercharger, hates raw flesh aging
    const transState = createIdeologyPreceptsState({ memes: ['transhumanist'] });
    const transAugmented = evaluateColonistPreceptModifiers(transState, {
      bionicsCount: 2,
      hasNeuralSupercharger: true,
      ageYears: 42,
    });
    const transUnaugmented = evaluateColonistPreceptModifiers(transState, {
      bionicsCount: 0,
      hasNeuralSupercharger: false,
      ageYears: 42,
    });
    check(
      transAugmented.moodDelta === 10 &&
        transAugmented.workSpeedMultiplier > 1.1 &&
        transAugmented.researchSpeedMultiplier > 1.2 &&
        transAugmented.enemyStrengthMultiplier === 1.0,
      `Transhumanist with bionics + supercharger must gain +10 mood & work/research boosts (got mood ${transAugmented.moodDelta}, work ${transAugmented.workSpeedMultiplier}, research ${transAugmented.researchSpeedMultiplier})`
    );
    check(
      transUnaugmented.moodDelta === -5 &&
        transUnaugmented.thoughts.some((t) => t.source === 'bionics_stance' && t.moodDelta === -5),
      `Transhumanist trapped in raw aging flesh must suffer -5 mood (got ${transUnaugmented.moodDelta})`
    );
    collectText(transAugmented.summary, transUnaugmented.summary, ...transAugmented.thoughts.map((t) => t.detail), ...transUnaugmented.thoughts.map((t) => t.detail));

    // 3b. Flesh Purity: hates bionics (-8), loves natural bodies (+5)
    const fleshState = createIdeologyPreceptsState({ memes: ['flesh_purity'] });
    const fleshBionic = evaluateColonistPreceptModifiers(fleshState, { bionicsCount: 1 });
    const fleshPure = evaluateColonistPreceptModifiers(fleshState, { bionicsCount: 0 });
    check(
      fleshBionic.moodDelta === -8 &&
        fleshBionic.thoughts.some((t) => t.source === 'bionics_stance' && t.moodDelta === -8),
      `Flesh Purity colonist with bionics must suffer exact -8 mood (got ${fleshBionic.moodDelta})`
    );
    check(
      fleshPure.moodDelta === 5 &&
        fleshPure.thoughts.some((t) => t.source === 'bionics_stance' && t.moodDelta === 5),
      `Flesh Purity colonist with natural body must gain exact +5 mood (got ${fleshPure.moodDelta})`
    );
    collectText(fleshBionic.summary, fleshPure.summary);

    // 3c. Tunneler: loves underground mining (+25% yield) & fungus, ignores darkness (+3 comfort)
    const tunnelerState = createIdeologyPreceptsState({ memes: ['tunneler'] });
    const tunnelerDarkUnderground = evaluateColonistPreceptModifiers(tunnelerState, {
      isUnderground: true,
      ateFungusMeal: true,
      inDarkness: true,
    });
    const baselineDark = evaluateColonistPreceptModifiers(
      createIdeologyPreceptsState({ memes: [] }),
      { inDarkness: true }
    );
    check(
      tunnelerDarkUnderground.ignoresDarkness &&
        tunnelerDarkUnderground.miningYieldMultiplier === 1.25 &&
        tunnelerDarkUnderground.moodDelta === 7 &&
        tunnelerDarkUnderground.combatPowerMultiplier > 1.1 &&
        tunnelerDarkUnderground.enemyStrengthMultiplier === 1.0,
      `Tunneler underground in darkness must ignore dark penalty, gain +25% mining & +7 mood (got mood ${tunnelerDarkUnderground.moodDelta}, mining ${tunnelerDarkUnderground.miningYieldMultiplier})`
    );
    check(
      !baselineDark.ignoresDarkness &&
        baselineDark.moodDelta === -4 &&
        baselineDark.workSpeedMultiplier < 1.0,
      `Non-tunneler in darkness must suffer -4 mood and work penalty (got mood ${baselineDark.moodDelta}, work ${baselineDark.workSpeedMultiplier})`
    );

    // 3d. Raider: mood bonus after raiding (+6), -6 restless mood if peaceful > 12 days!
    let raiderState = createIdeologyPreceptsState({ day: 1, memes: ['raider'] });
    const raiderDay1 = evaluateColonistPreceptModifiers(raiderState, { inActiveCombat: false });
    check(
      raiderDay1.moodDelta === 0 && !raiderDay1.raiderRestlessActive,
      'Raider on Day 1 must get neither free raid euphoria nor premature restlessness'
    );
    raiderState = stepIdeologyPreceptsDaily(raiderState, 13); // Day 14 -> > 12 peaceful days
    const raiderRestless = evaluateColonistPreceptModifiers(raiderState);
    check(
      raiderRestless.raiderRestlessActive &&
        raiderRestless.moodDelta === -6 &&
        raiderRestless.combatPowerMultiplier === 1.12 &&
        raiderRestless.enemyStrengthMultiplier === 1.0,
      `Raider peaceful > 12 days must suffer exact -6 restless mood (got mood ${raiderRestless.moodDelta}, restless=${raiderRestless.raiderRestlessActive})`
    );
    raiderState = recordColonyIdeologyEvent(raiderState, { type: 'offensive_raid_completed' });
    const raiderPostRaid = evaluateColonistPreceptModifiers(raiderState, { inActiveCombat: true });
    check(
      !raiderPostRaid.raiderRestlessActive &&
        raiderPostRaid.thoughts.some((t) => t.source === 'raiding_stance' && t.moodDelta === 6) &&
        raiderPostRaid.thoughts.some((t) => t.source === 'combat_fervor' && t.moodDelta === 3) &&
        raiderPostRaid.moodDelta === 9,
      `Raider after offensive raid + combat must gain +6 raid & +3 fervor = +9 mood (got ${raiderPostRaid.moodDelta})`
    );
    // Advance exactly 12 days -> still within 12-day grace, then +1 day -> restless again
    const raiderDay12After = stepIdeologyPreceptsDaily(raiderState, 12);
    check(
      !evaluateColonistPreceptModifiers(raiderDay12After).raiderRestlessActive,
      'Raider exactly 12 days after offensive raid must not yet be restless'
    );
    const raiderDay13After = stepIdeologyPreceptsDaily(raiderDay12After, 1);
    check(
      evaluateColonistPreceptModifiers(raiderDay13After).raiderRestlessActive &&
        evaluateColonistPreceptModifiers(raiderDay13After).moodDelta === -6,
      'Raider 13 days after offensive raid (> 12 days) must return to -6 restless mood'
    );

    // 3e. Collectivist: +12% work drive, forbids selfish luxury (-4 vs +3 humble)
    const collState = createIdeologyPreceptsState({ memes: ['collectivist'] });
    const collHumble = evaluateColonistPreceptModifiers(collState, { hasSelfishLuxury: false });
    const collLuxury = evaluateColonistPreceptModifiers(collState, { hasSelfishLuxury: true });
    check(
      collHumble.workSpeedMultiplier === 1.12 &&
        collHumble.forbidsSelfishLuxury &&
        collHumble.thoughts.some((t) => t.source === 'feast_expectation' && t.moodDelta === 3),
      `Collectivist must grant +12% work drive (1.12x) and humble bonus (got work ${collHumble.workSpeedMultiplier})`
    );
    check(
      collLuxury.thoughts.some((t) => t.source === 'feast_expectation' && t.moodDelta === -4) &&
        collLuxury.moodDelta < collHumble.moodDelta,
      'Collectivist indulging selfish luxury must incur -4 mood penalty'
    );

    // 3f. Tree Connection: loves nature/groves (+5), -6 mood if mass tree cutting
    let treeState = createIdeologyPreceptsState({ memes: ['tree_connection'] });
    const treeGrove = evaluateColonistPreceptModifiers(treeState, { nearSacredGrove: true });
    check(
      treeGrove.thoughts.some((t) => t.source === 'tree_cutting' && t.moodDelta === 5),
      `Tree Connection with intact grove must gain +5 mood (got ${treeGrove.moodDelta})`
    );
    treeState = recordColonyIdeologyEvent(treeState, { type: 'trees_cut', count: 6 });
    const treeMassCut = evaluateColonistPreceptModifiers(treeState, { nearSacredGrove: true });
    check(
      treeMassCut.thoughts.some((t) => t.source === 'tree_cutting' && t.moodDelta === -6),
      `Tree Connection after mass tree cutting must suffer exact -6 mood (got ${treeMassCut.moodDelta})`
    );
    // Natural recovery heals logging grief over several days
    treeState = stepIdeologyPreceptsDaily(treeState, 5);
    const treeHealed = evaluateColonistPreceptModifiers(treeState, { nearSacredGrove: true });
    check(
      treeHealed.thoughts.some((t) => t.source === 'tree_cutting' && t.moodDelta === 5),
      'Tree Connection mood must recover naturally after days without tree cutting'
    );

    // 3g. High Life: loves tea/brew festivals (+5) & craft trade (+10% non-arbitrage)
    let highLifeState = createIdeologyPreceptsState({ day: 12, memes: ['high_life'] });
    const hlDry = evaluateColonistPreceptModifiers(highLifeState, { consumedTeaOrBrew: false });
    check(
      hlDry.thoughts.some((t) => t.source === 'feast_expectation' && t.moodDelta === -3) &&
        hlDry.tradeCraftMarginBonusPct === 10,
      'High Life without tea/brew past Day 10 must feel -3 dry longing while keeping +10% craft trade perk'
    );
    highLifeState = recordColonyIdeologyEvent(highLifeState, { type: 'tea_brew_served' });
    const hlFestive = evaluateColonistPreceptModifiers(highLifeState);
    check(
      hlFestive.thoughts.some((t) => t.source === 'feast_expectation' && t.moodDelta === 5),
      'High Life after tea/brew service must gain +5 celebratory mood'
    );

    // 3h. Void Worship: embraces Anomaly Monolith & Xeno-Ascension research (+20%), hates suppression (-6)
    let voidState = createIdeologyPreceptsState({ memes: ['void_worship'] });
    voidState = recordColonyIdeologyEvent(voidState, { type: 'anomaly_posture_changed', posture: 'studied' });
    const voidStudying = evaluateColonistPreceptModifiers(voidState);
    check(
      voidStudying.researchSpeedMultiplier === 1.2 &&
        voidStudying.anomalyResearchMultiplier === 1.2 &&
        voidStudying.ignoresDarkness &&
        voidStudying.thoughts.some((t) => t.source === 'anomaly_study' && t.moodDelta === 5),
      `Void Worship studying Monolith must grant +20% research (1.20x) and +5 mood (got research ${voidStudying.researchSpeedMultiplier}, anomaly ${voidStudying.anomalyResearchMultiplier}, mood ${voidStudying.moodDelta})`
    );
    voidState = recordColonyIdeologyEvent(voidState, { type: 'anomaly_posture_changed', posture: 'suppressed' });
    const voidSuppressed = evaluateColonistPreceptModifiers(voidState);
    check(
      voidSuppressed.thoughts.some((t) => t.source === 'anomaly_study' && t.moodDelta === -6),
      `Void Worship when Monolith is suppressed must suffer -6 mood (got ${voidSuppressed.moodDelta})`
    );

    // 3i. Remaining precepts: charity_stance, slavery_stance, execution_stance, research_speed(slowed), raiding_stance(prohibited)
    let preceptFull = createIdeologyPreceptsState({
      day: 15,
      memes: [],
      preceptOverrides: {
        raiding_stance: 'prohibited',
        research_speed: 'slowed',
        mining_yield: 'proficient',
        charity_stance: 'essential',
        slavery_stance: 'horrible',
        execution_stance: 'abhorrent',
      },
    });
    preceptFull = recordColonyIdeologyEvent(preceptFull, { type: 'charity_performed' });
    preceptFull = recordColonyIdeologyEvent(preceptFull, { type: 'captive_labor_changed', active: true });
    preceptFull = recordColonyIdeologyEvent(preceptFull, { type: 'execution_performed', guilty: true });
    const evalAllMisc = evaluateColonistPreceptModifiers(preceptFull);
    check(
      evalAllMisc.researchSpeedMultiplier === 0.85 &&
        evalAllMisc.miningYieldMultiplier === 1.12 &&
        evalAllMisc.thoughts.some((t) => t.source === 'raiding_stance' && t.moodDelta === 2) &&
        evalAllMisc.thoughts.some((t) => t.source === 'research_speed' && t.moodDelta === 2) &&
        evalAllMisc.thoughts.some((t) => t.source === 'charity_stance' && t.moodDelta === 7) &&
        evalAllMisc.thoughts.some((t) => t.source === 'slavery_stance' && t.moodDelta === -6) &&
        evalAllMisc.thoughts.some((t) => t.source === 'execution_stance' && t.moodDelta === -6),
      'All remaining precepts (prohibited raiding, slowed research, proficient mining, essential charity, horrible slavery, abhorrent execution) must evaluate accurately'
    );

    // Check charity refusal, honorable slavery, justified_only innocent execution, respected guilty execution
    let miscAlt = createIdeologyPreceptsState({
      day: 10,
      memes: [],
      preceptOverrides: {
        charity_stance: 'essential',
        slavery_stance: 'honorable',
        execution_stance: 'justified_only',
      },
    });
    miscAlt = recordColonyIdeologyEvent(miscAlt, { type: 'charity_refused' });
    miscAlt = recordColonyIdeologyEvent(miscAlt, { type: 'captive_labor_changed', active: true });
    miscAlt = recordColonyIdeologyEvent(miscAlt, { type: 'execution_performed', guilty: false });
    const evalMiscAlt = evaluateColonistPreceptModifiers(miscAlt);
    check(
      evalMiscAlt.thoughts.some((t) => t.source === 'charity_stance' && t.moodDelta === -5) &&
        evalMiscAlt.thoughts.some((t) => t.source === 'slavery_stance' && t.moodDelta === 3) &&
        evalMiscAlt.thoughts.some((t) => t.source === 'execution_stance' && t.moodDelta === -4),
      'Charity refusal (-5), honorable captive labor (+3), and unjustified execution (-4) must evaluate accurately'
    );

    // ========================================================================
    // 4. Moral Guide Conversion, Certainty (0..100), 3-Day Cooldown & Resistance
    // ========================================================================
    const guideId24 = 'col_m5k9x2p1_guide_0001'; // 23 chars (real uid('col') format)
    const dissenterId26 = 'col_m5k9x2p1_dissent_0002'; // 25 chars
    const stubbornId32 = 'col_1234567890123456789012345678'; // exact 32 chars!

    let convState = createIdeologyPreceptsState({
      seed: 6404,
      day: 1,
      creedId: 'creed_iron_horizon',
      creedName: 'Iron Horizon',
      memes: ['transhumanist', 'collectivist'],
      colonists: [
        { id: guideId24, name: 'Elena Vance', certaintyPct: 92 },
        {
          id: dissenterId26,
          name: 'Marcus Reed',
          creedId: 'creed_nomad_way',
          creedName: 'Nomad Way',
          certaintyPct: 62,
        },
        {
          id: stubbornId32,
          name: 'Kira Solis',
          creedId: 'creed_old_earth',
          creedName: 'Old Earth',
          certaintyPct: 95,
        },
      ],
    });

    // Dissenter must NOT receive colony creed buffs before conversion
    const dissenterBeforeEval = evaluateColonistPreceptModifiers(convState, {
      colonistId: dissenterId26,
      bionicsCount: 2,
    });
    check(
      !dissenterBeforeEval.followsColonyCreed &&
        dissenterBeforeEval.moodDelta === -3 &&
        dissenterBeforeEval.workSpeedMultiplier === 1.0,
      'Foreign-creed dissenter must suffer -3 tension and receive no colony-creed meme buffs'
    );
    collectText(dissenterBeforeEval.summary);

    // Reject appointing dissenter as Moral Guide
    const badGuideAssign = assignMoralGuide(convState, dissenterId26);
    check(!badGuideAssign.result.ok && badGuideAssign.state.moralGuideId === null, 'Dissenter cannot be assigned as Moral Guide');
    collectText(badGuideAssign.result.reason);

    // Assign adherent as Moral Guide
    const goodGuideAssign = assignMoralGuide(convState, guideId24);
    check(goodGuideAssign.result.ok && goodGuideAssign.state.moralGuideId === guideId24, 'Colony adherent must be appointed Moral Guide with full 23-char ID preserved');
    convState = goodGuideAssign.state;
    collectText(goodGuideAssign.result.summary);

    // Self-target conversion must fail
    const selfConv = performMoralConversion(convState, {
      targetColonistId: guideId24,
      guideSocialSkill: 14,
    });
    check(!selfConv.result.ok, 'Moral Guide cannot target themselves for conversion');
    collectText(selfConv.result.reason);

    // Demonstrate real resistance risk across deterministic seeds/attempts with weak social + stubborn target
    let sawResistance = false;
    let sawPersuasion = false;
    for (let trialSeed = 1; trialSeed <= 25; trialSeed += 1) {
      const trialState = createIdeologyPreceptsState({
        seed: trialSeed,
        day: 2,
        creedId: 'creed_iron_horizon',
        creedName: 'Iron Horizon',
        colonists: [
          { id: guideId24, name: 'Elena Vance', certaintyPct: 90 },
          {
            id: stubbornId32,
            name: 'Kira Solis',
            creedId: 'creed_old_earth',
            creedName: 'Old Earth',
            certaintyPct: 95,
          },
        ],
        moralGuideId: guideId24,
      });
      const attempt = performMoralConversion(trialState, {
        targetColonistId: stubbornId32,
        guideSocialSkill: 2,
        targetStubbornnessPct: 80,
      });
      if (attempt.result.ok && attempt.result.resisted) {
        sawResistance = true;
        check(
          attempt.result.certaintyAfter >= attempt.result.certaintyBefore &&
            !attempt.result.converted &&
            getMoralConversionCooldownRemainingDays(attempt.state) === MORAL_CONVERSION_COOLDOWN_DAYS,
          'Resisted conversion must not lower certainty and MUST still consume 3-day cooldown'
        );
        collectText(attempt.result.summary);
        break;
      }
    }
    check(sawResistance, 'Moral Guide conversion must exhibit real failure/resistance risk against high-certainty stubborn targets');

    // Perform sustained conversion campaign with skilled Moral Guide (Social 16) + 3-day cooldown checks
    let steps = 0;
    let convertedOk = false;
    while (!convertedOk && steps < 12) {
      const convAttempt = performMoralConversion(convState, {
        targetColonistId: dissenterId26,
        guideSocialSkill: 16,
        targetMoodPct: 30,
      });
      check(convAttempt.result.ok && convAttempt.result.attempted, `Conversion step ${steps + 1} should execute when off cooldown`);
      collectText(convAttempt.result.summary);

      if (!convAttempt.result.resisted) {
        sawPersuasion = true;
      }
      convState = convAttempt.state;

      // Immediately attempting again MUST fail due to 3-day cooldown!
      if (steps === 0) {
        check(
          getMoralConversionCooldownRemainingDays(convState) === 3,
          `Cooldown immediately after sermon must be 3 days (got ${getMoralConversionCooldownRemainingDays(convState)})`
        );
        const blockedCd = performMoralConversion(convState, {
          targetColonistId: stubbornId32,
          guideSocialSkill: 16,
        });
        check(!blockedCd.result.ok && Boolean(blockedCd.result.reason?.includes('cooldown')), 'Conversion sermon must be blocked during 3-day cooldown');
        collectText(blockedCd.result.reason);

        const dayPlus2 = stepIdeologyPreceptsDaily(convState, 2);
        check(
          getMoralConversionCooldownRemainingDays(dayPlus2) === 1 &&
            !performMoralConversion(dayPlus2, { targetColonistId: stubbornId32, guideSocialSkill: 16 }).result.ok,
          'Conversion sermon must remain blocked after only 2 days'
        );
      }

      if (convAttempt.result.converted) {
        convertedOk = true;
        const convertedCol = convState.colonists.find((c) => c.id === dissenterId26);
        check(
          Boolean(
            convertedCol &&
              convertedCol.creedId === convState.creed.id &&
              convertedCol.certaintyPct === POST_CONVERSION_INITIAL_CERTAINTY_PCT
          ),
          `Converted colonist must join colony creed at ${POST_CONVERSION_INITIAL_CERTAINTY_PCT}% initial certainty`
        );
      } else {
        convState = stepIdeologyPreceptsDaily(convState, MORAL_CONVERSION_COOLDOWN_DAYS);
      }
      steps += 1;
    }

    check(sawPersuasion && convertedOk, 'Skilled Moral Guide must reduce dissenter certainty and complete conversion over cooldown cycles');

    // Once converted, colonist cannot be converted again and now receives full colony creed buffs
    const alreadyConvertedAttempt = performMoralConversion(
      stepIdeologyPreceptsDaily(convState, 3),
      { targetColonistId: dissenterId26, guideSocialSkill: 16 }
    );
    check(!alreadyConvertedAttempt.result.ok, 'Already-converted colony adherent cannot be targeted for conversion again');
    collectText(alreadyConvertedAttempt.result.reason);

    const convertedEval = evaluateColonistPreceptModifiers(convState, {
      colonistId: dissenterId26,
      bionicsCount: 1,
    });
    check(
      convertedEval.followsColonyCreed &&
        convertedEval.workSpeedMultiplier > 1.15 &&
        convertedEval.moodDelta > 0,
      'Newly converted colonist must immediately benefit from colony-creed meme & precept modifiers'
    );

    // ========================================================================
    // 5. Altar / Ideogram Ritual Quality Calculator & All 5 Rituals (Awful..Unforgettable)
    // ========================================================================
    let ritualState = createIdeologyPreceptsState({
      seed: 6404,
      day: 1,
      creedName: 'Solar Lanterns',
      memes: ['high_life', 'raider'],
      altar: { hasAltar: false, hasIdeogram: false, roomTier: 'awful', reliquarySlots: 3 },
      colonists: [
        { id: guideId24, name: 'Elena Vance', certaintyPct: 90 },
        { id: 'col_m5k9x2p1_0003', name: 'Taro Sato', certaintyPct: 85 },
        { id: 'col_m5k9x2p1_0004', name: 'Nadia Chen', certaintyPct: 82 },
        { id: 'col_m5k9x2p1_0005', name: 'Gideon Park', certaintyPct: 80 },
        { id: 'col_m5k9x2p1_0006', name: 'Lina Okafor', certaintyPct: 88 },
        {
          id: dissenterId26,
          name: 'Marcus Reed',
          creedId: 'creed_outsider',
          creedName: 'Outsider Way',
          certaintyPct: 70,
        },
      ],
      moralGuideId: guideId24,
    });

    // Zero freebies: ritual MUST fail with empty festival stockpile
    const emptyFail = performIdeologyRitual(ritualState, {
      ritualId: 'lantern_festival',
      participantCount: 4,
    });
    check(
      !emptyFail.result.ok &&
        Boolean(emptyFail.result.reason?.includes('missing')) &&
        emptyFail.state.totalRitualsHeld === 0 &&
        getRitualCooldownRemainingDays(emptyFail.state, 'lantern_festival') === 0,
      'Ritual must fail cleanly with zero freebies when festival supplies are missing'
    );
    collectText(emptyFail.result.reason);

    // Relic Veneration must fail when 0 relics are enshrined
    ritualState = depositFestivalResources(ritualState, {
      meals: 120,
      wood: 600,
      silver: 1200,
      teaBrew: 30,
    });
    const noRelicVeneration = performIdeologyRitual(ritualState, {
      ritualId: 'relic_veneration',
      participantCount: 5,
    });
    check(
      !noRelicVeneration.result.ok && Boolean(noRelicVeneration.result.reason?.includes('Sacred Relic')),
      'Relic Veneration must require at least one enshrined Sacred Relic'
    );
    collectText(noRelicVeneration.result.reason);

    // Monotonic quality scaling verification across all 5 factors
    const qBare = calculateRitualQuality(ritualState, {
      ritualId: 'funeral_remembrance',
      participantCount: 1,
      moralGuidePresent: false,
      hasAltarOverride: false,
      hasIdeogramOverride: false,
      roomTierOverride: 'awful',
      enshrinedRelicCountOverride: 0,
    });
    const qIdeogram = calculateRitualQuality(ritualState, {
      ritualId: 'funeral_remembrance',
      participantCount: 3,
      moralGuidePresent: false,
      hasAltarOverride: false,
      hasIdeogramOverride: true,
      roomTierOverride: 'mediocre',
      enshrinedRelicCountOverride: 0,
    });
    const qAltarFun = calculateRitualQuality(ritualState, {
      ritualId: 'funeral_remembrance',
      participantCount: 4,
      moralGuidePresent: true,
      guideSocialSkill: 10,
      hasAltarOverride: true,
      roomTierOverride: 'decent',
      enshrinedRelicCountOverride: 0,
    });
    const qGrandWithRelic = calculateRitualQuality(ritualState, {
      ritualId: 'funeral_remembrance',
      participantCount: 5,
      moralGuidePresent: true,
      guideSocialSkill: 15,
      hasAltarOverride: true,
      roomTierOverride: 'very_impressive',
      enshrinedRelicCountOverride: 1,
    });
    const qGrandTwoRelics = calculateRitualQuality(ritualState, {
      ritualId: 'funeral_remembrance',
      participantCount: 5,
      moralGuidePresent: true,
      guideSocialSkill: 15,
      hasAltarOverride: true,
      roomTierOverride: 'very_impressive',
      enshrinedRelicCountOverride: 2,
    });

    check(
      qBare.qualityPct < qIdeogram.qualityPct &&
        qIdeogram.qualityPct < qAltarFun.qualityPct &&
        qAltarFun.qualityPct < qGrandWithRelic.qualityPct &&
        qGrandWithRelic.relicShrineBonusPct === 10 &&
        qGrandTwoRelics.relicShrineBonusPct === 20,
      `Ritual quality must scale strictly with Altar, Room tier, Participants, Guide, and +10% per Relic (got ${qBare.qualityPct}, ${qIdeogram.qualityPct}, ${qAltarFun.qualityPct}, ${qGrandWithRelic.qualityPct})`
    );
    collectText(qBare.summary, qIdeogram.summary, qAltarFun.summary, qGrandWithRelic.summary);

    // Execute Awful outcome (no altar, awful room, 1 participant, no guide)
    const mealsBeforeAwful = ritualState.festivalStockpile.meals;
    const silverBeforeAwful = ritualState.festivalStockpile.silver;
    const awfulRun = performIdeologyRitual(ritualState, {
      ritualId: 'funeral_remembrance',
      participantCount: 1,
      moralGuidePresent: false,
      hasAltarOverride: false,
      hasIdeogramOverride: false,
      roomTierOverride: 'awful',
    });
    check(
      awfulRun.result.ok &&
        awfulRun.result.outcomeTier === 'awful' &&
        awfulRun.result.moodDelta === -5 &&
        awfulRun.result.developmentPointsAwarded === 0 &&
        !awfulRun.result.inspiredRecruitTriggered &&
        awfulRun.state.festivalStockpile.meals === mealsBeforeAwful - RITUAL_CATALOG.funeral_remembrance.resourceCost.meals &&
        awfulRun.state.festivalStockpile.silver === silverBeforeAwful - RITUAL_CATALOG.funeral_remembrance.resourceCost.silver,
      `Awful ritual must deduct real supplies, deal -5 mood, award 0 dev points (got tier=${awfulRun.result.outcomeTier}, mood=${awfulRun.result.moodDelta})`
    );
    collectText(awfulRun.result.summary);
    ritualState = awfulRun.state;

    // 6-day cooldown guard on funeral_remembrance
    check(
      getRitualCooldownRemainingDays(ritualState, 'funeral_remembrance') === 6,
      'Ritual cooldown immediately after execution must be 6 days'
    );
    const cdBlocked = performIdeologyRitual(ritualState, {
      ritualId: 'funeral_remembrance',
      participantCount: 4,
    });
    check(!cdBlocked.result.ok && Boolean(cdBlocked.result.reason?.includes('cooldown')), 'Repeating same ritual inside 6-day cooldown must fail');
    collectText(cdBlocked.result.reason);

    // Ritual mood delta reflects in evaluateColonistPreceptModifiers and decays over time
    const evalAfterAwful = evaluateColonistPreceptModifiers(ritualState, { colonistId: guideId24 });
    check(evalAfterAwful.ritualMoodDelta === -5, `Awful ritual -5 mood must appear in colonist modifiers (got ${evalAfterAwful.ritualMoodDelta})`);
    const afterMoodDecay = stepIdeologyPreceptsDaily(ritualState, 5);
    check(
      evaluateColonistPreceptModifiers(afterMoodDecay, { colonistId: guideId24 }).ritualMoodDelta === 0,
      'Ritual mood modifier must decay to 0 after duration expires'
    );

    // Execute Boring outcome (Ideogram, mediocre room, 2 participants, no guide) on duel_gladiator
    const boringRun = performIdeologyRitual(ritualState, {
      ritualId: 'duel_gladiator',
      participantCount: 2,
      moralGuidePresent: false,
      hasAltarOverride: false,
      hasIdeogramOverride: true,
      roomTierOverride: 'mediocre',
    });
    check(
      boringRun.result.ok &&
        boringRun.result.outcomeTier === 'boring' &&
        boringRun.result.moodDelta === -1 &&
        boringRun.result.developmentPointsAwarded === 0,
      `Boring ritual must resolve cleanly with -1 mood and 0 dev points (got tier=${boringRun.result.outcomeTier}, q=${boringRun.result.quality?.qualityPct})`
    );
    collectText(boringRun.result.summary);
    ritualState = boringRun.state;

    // Execute Fun outcome (Altar, decent room, 4 participants, guide Social 10) on lantern_festival
    ritualState = configureAltarSanctuary(ritualState, {
      hasAltar: true,
      roomTier: 'decent',
      reliquarySlots: 3,
    });
    const funRun = performIdeologyRitual(ritualState, {
      ritualId: 'lantern_festival',
      participantCount: 4,
      moralGuidePresent: true,
      guideSocialSkill: 10,
    });
    check(
      funRun.result.ok &&
        funRun.result.outcomeTier === 'fun' &&
        funRun.result.moodDelta === 6 &&
        funRun.result.developmentPointsAwarded === 1 &&
        !funRun.result.inspiredRecruitTriggered,
      `Fun ritual must resolve cleanly with +6 mood and +1 Development Point (got tier=${funRun.result.outcomeTier}, q=${funRun.result.quality?.qualityPct})`
    );
    collectText(funRun.result.summary);
    ritualState = funRun.state;

    // Execute Unforgettable outcome on conversion_ceremony -> immediate dissenter conversion!
    ritualState = configureAltarSanctuary(ritualState, {
      hasAltar: true,
      roomTier: 'unbelievably_impressive',
      reliquarySlots: 3,
    });
    const unforgetConv = performIdeologyRitual(ritualState, {
      ritualId: 'conversion_ceremony',
      participantCount: 6,
      moralGuidePresent: true,
      guideSocialSkill: 18,
      targetDissenterId: dissenterId26,
    });
    check(
      unforgetConv.result.ok &&
        unforgetConv.result.outcomeTier === 'unforgettable' &&
        unforgetConv.result.moodDelta === 12 &&
        unforgetConv.result.developmentPointsAwarded === 2 &&
        unforgetConv.result.conversionConverted &&
        unforgetConv.state.colonists.find((c) => c.id === dissenterId26)?.creedId === unforgetConv.state.creed.id,
      `Unforgettable Conversion Ceremony must award +12 mood, +2 dev pts, and immediately convert dissenter (got tier=${unforgetConv.result.outcomeTier}, converted=${unforgetConv.result.conversionConverted})`
    );
    collectText(unforgetConv.result.summary);
    ritualState = unforgetConv.state;

    // Advance 6 days -> lantern_festival cooldown clears -> run Unforgettable lantern_festival for Inspired Recruit!
    ritualState = stepIdeologyPreceptsDaily(ritualState, RITUAL_COOLDOWN_DAYS);
    check(
      getRitualCooldownRemainingDays(ritualState, 'lantern_festival') === 0,
      'Lantern Festival cooldown must clear after exactly 6 days'
    );
    const unforgetLantern = performIdeologyRitual(ritualState, {
      ritualId: 'lantern_festival',
      participantCount: 6,
      moralGuidePresent: true,
      guideSocialSkill: 18,
    });
    check(
      unforgetLantern.result.ok &&
        unforgetLantern.result.outcomeTier === 'unforgettable' &&
        unforgetLantern.result.moodDelta === 12 &&
        unforgetLantern.result.developmentPointsAwarded === 2 &&
        unforgetLantern.result.inspiredRecruitTriggered &&
        unforgetLantern.state.totalInspiredRecruits === 1,
      'Unforgettable Sky Lantern Festival must award +12 mood, +2 Development Points, and trigger an Inspired Recruit'
    );
    collectText(unforgetLantern.result.summary);
    ritualState = unforgetLantern.state;

    // ========================================================================
    // 6. 3 Sacred Relic Hunt Chains (3 Clues, Recovery, Guardian Defense & Enshrining)
    // ========================================================================
    // Zero freebies: unverified evidence rejected
    const unverifiedClue = advanceRelicInvestigation(ritualState, {
      relicId: 'solar_chalice',
      source: 'completed_quest',
      sourceRefId: 'quest_001',
      evidenceVerified: false,
    });
    check(!unverifiedClue.result.ok, 'Unverified clue must be rejected');
    collectText(unverifiedClue.result.reason);

    // Zero freebies: cannot recover Solar Chalice with 0 clues
    const earlyRecover0 = recoverSacredRelic(ritualState, {
      relicId: 'solar_chalice',
      expeditionPower: 100,
    });
    check(!earlyRecover0.result.ok && !earlyRecover0.result.recovered, 'Cannot recover Sacred Relic with 0/3 clues');
    collectText(earlyRecover0.result.reason);

    // Clue 1/3
    const clue1 = advanceRelicInvestigation(ritualState, {
      relicId: 'solar_chalice',
      source: 'completed_quest',
      sourceRefId: 'quest_caravan_alpha',
    });
    check(clue1.result.ok && clue1.result.cluesAfter === 1 && !clue1.result.locationRevealed, 'Clue 1/3 must advance Solar Chalice to investigating');
    collectText(clue1.result.summary);
    ritualState = clue1.state;

    // Duplicate replay of same quest MUST fail (zero freebies!)
    const dupClue = advanceRelicInvestigation(ritualState, {
      relicId: 'solar_chalice',
      source: 'completed_quest',
      sourceRefId: 'quest_caravan_alpha',
    });
    check(!dupClue.result.ok && dupClue.state.relics.solar_chalice.cluesFound === 1, 'Duplicate clue source replay must be blocked');
    collectText(dupClue.result.reason);

    // Clue 2/3 + verify recovery still blocked at 2/3 clues
    const clue2 = advanceRelicInvestigation(ritualState, {
      relicId: 'solar_chalice',
      source: 'ancient_vault',
      sourceRefId: 'vault_rim_sector_7',
    });
    check(clue2.result.ok && clue2.result.cluesAfter === 2 && !clue2.result.locationRevealed, 'Clue 2/3 must not reveal final location yet');
    ritualState = clue2.state;
    const earlyRecover2 = recoverSacredRelic(ritualState, {
      relicId: 'solar_chalice',
      expeditionPower: 100,
    });
    check(!earlyRecover2.result.ok, 'Cannot recover Sacred Relic with only 2/3 clues');

    // Clue 3/3 -> unlocks location_revealed!
    const clue3 = advanceRelicInvestigation(ritualState, {
      relicId: 'solar_chalice',
      source: 'raid_intel',
      sourceRefId: 'raid_camp_north_9',
    });
    check(
      clue3.result.ok &&
        clue3.result.cluesAfter === 3 &&
        clue3.result.locationRevealed &&
        clue3.state.relics.solar_chalice.status === 'location_revealed',
      '3rd distinct clue must unlock Solar Chalice vault location'
    );
    collectText(clue3.result.summary);
    ritualState = clue3.state;

    // Under-strength expedition MUST be repelled by unnerfed guardians (spending real supplies!)
    const silverBeforeRepel = ritualState.festivalStockpile.silver;
    const repelled = recoverSacredRelic(ritualState, {
      relicId: 'solar_chalice',
      expeditionPower: 25,
    });
    check(
      !repelled.result.ok &&
        repelled.result.repelledByGuardians &&
        !repelled.result.recovered &&
        repelled.state.relics.solar_chalice.status === 'location_revealed' &&
        repelled.state.festivalStockpile.silver < silverBeforeRepel,
      'Under-strength relic expedition must be repelled by unnerfed guardians while spending real supplies'
    );
    collectText(repelled.result.summary);
    ritualState = repelled.state;

    // Properly provisioned expedition succeeds & recovers Solar Chalice (+3 Dev Points)
    const devBeforeRelic = ritualState.creed.developmentPoints;
    const recSolar = recoverSacredRelic(ritualState, {
      relicId: 'solar_chalice',
      expeditionPower: 80,
    });
    check(
      recSolar.result.ok &&
        recSolar.result.recovered &&
        recSolar.result.developmentPointsAwarded === RELIC_RECOVERY_DEV_POINTS &&
        recSolar.state.creed.developmentPoints === devBeforeRelic + RELIC_RECOVERY_DEV_POINTS &&
        recSolar.state.relics.solar_chalice.status === 'recovered',
      'Strong relic expedition must recover Solar Chalice and award Development Points'
    );
    collectText(recSolar.result.summary);
    ritualState = recSolar.state;

    // Enshrine fails without an Altar
    const noAltarTmp = configureAltarSanctuary(ritualState, { hasAltar: false });
    const enshrineFailNoAltar = enshrineSacredRelic(noAltarTmp, 'solar_chalice');
    check(!enshrineFailNoAltar.result.ok, 'Enshrining Sacred Relic must fail without a built Altar');
    collectText(enshrineFailNoAltar.result.reason);

    // Enshrine Solar Chalice on Altar -> +10% Ritual Quality & +8 Pilgrimage Goodwill
    const enshrineSolar = enshrineSacredRelic(ritualState, 'solar_chalice');
    check(
      enshrineSolar.result.ok &&
        enshrineSolar.result.enshrinedCount === 1 &&
        enshrineSolar.result.ritualQualityBonusPct === RELIC_RITUAL_QUALITY_BONUS_PCT &&
        enshrineSolar.result.pilgrimageGoodwillDelta === RELIC_PILGRIMAGE_GOODWILL_BONUS &&
        enshrineSolar.state.pilgrimageGoodwill >= RELIC_PILGRIMAGE_GOODWILL_BONUS,
      'Enshrining Solar Chalice must grant +10% Ritual Quality and +8 Pilgrimage Goodwill'
    );
    collectText(enshrineSolar.result.summary);
    ritualState = enshrineSolar.state;

    // Now Relic Veneration ritual unlocks and boosts Pilgrimage Goodwill!
    const goodwillBeforeVen = ritualState.pilgrimageGoodwill;
    const venerationRun = performIdeologyRitual(ritualState, {
      ritualId: 'relic_veneration',
      participantCount: 6,
      moralGuidePresent: true,
      guideSocialSkill: 16,
    });
    check(
      venerationRun.result.ok &&
        venerationRun.result.outcomeTier === 'unforgettable' &&
        venerationRun.result.quality?.relicShrineBonusPct === 10 &&
        venerationRun.result.pilgrimageGoodwillDelta > 0 &&
        venerationRun.state.pilgrimageGoodwill > goodwillBeforeVen,
      'Relic Veneration with enshrined Solar Chalice must succeed, include +10% relic shrine quality, and increase Pilgrimage Goodwill'
    );
    collectText(venerationRun.result.summary);
    ritualState = venerationRun.state;

    // Complete remaining 2 Sacred Relic chains (archon_codex & hearthstone_crown) with 3 clues each + autoEnshrine
    for (const rid of ['archon_codex', 'hearthstone_crown'] as const) {
      const sources: readonly ('completed_quest' | 'ancient_vault' | 'monolith_archive')[] = [
        'completed_quest',
        'ancient_vault',
        'monolith_archive',
      ];
      for (let i = 0; i < 3; i += 1) {
        const adv = advanceRelicInvestigation(ritualState, {
          relicId: rid,
          source: sources[i],
          sourceRefId: `${rid}_lead_${i + 1}`,
        });
        check(adv.result.ok && adv.result.cluesAfter === i + 1, `${rid} clue ${i + 1}/3 must advance cleanly`);
        ritualState = adv.state;
      }
      const rec = recoverSacredRelic(ritualState, {
        relicId: rid,
        expeditionPower: 95,
        autoEnshrine: true,
      });
      check(rec.result.ok && rec.result.recovered && rec.result.enshrined, `${rid} must recover and auto-enshrine cleanly`);
      collectText(rec.result.summary);
      ritualState = rec.state;
    }

    const allRelicBonuses = getEnshrinedRelicBonuses(ritualState);
    check(
      allRelicBonuses.enshrinedCount === 3 &&
        allRelicBonuses.ritualQualityBonusPct === 30 &&
        allRelicBonuses.pilgrimageGoodwillBonus === 24 &&
        allRelicBonuses.researchBonusPct === 4 &&
        allRelicBonuses.colonyMoodBonus === 5,
      `All 3 enshrined Sacred Relics must grant +30% ritual quality, +24 pilgrimage base, +4% Archon research, +5 colony mood (got ${JSON.stringify(allRelicBonuses)})`
    );

    // Earned Development Points now unlock fluid Creed Reform!
    check(
      ritualState.creed.developmentPoints >= REFORM_DEVELOPMENT_POINT_COST,
      `Colony must have earned enough Development Points for reform (got ${ritualState.creed.developmentPoints})`
    );
    const devBeforeReform = ritualState.creed.developmentPoints;
    const reformed = reformColonyCreed(ritualState, {
      creedName: 'Radiant Horizon',
      memes: ['high_life', 'raider', 'void_worship'],
    });
    check(
      reformed.result.ok &&
        reformed.state.creed.reformsCompleted === 1 &&
        reformed.state.creed.developmentPoints === devBeforeReform - REFORM_DEVELOPMENT_POINT_COST &&
        reformed.state.creed.memes.includes('void_worship'),
      'Fluid creed reform must succeed once Development Points are earned and deduct exact point cost'
    );
    collectText(reformed.result.summary);
    ritualState = reformed.state;

    // ========================================================================
    // 7. Zero Trade Arbitrage Invariant
    // ========================================================================
    const quoteNormal = computeIdeologyTradeQuote(createIdeologyPreceptsState({ memes: ['collectivist'] }), {
      baseMarketValue: 100,
    });
    const quoteHighLife = computeIdeologyTradeQuote(ritualState, {
      baseMarketValue: 100,
      isCraftOrBrewGood: true,
    });
    const quoteExtreme = computeIdeologyTradeQuote(ritualState, {
      baseMarketValue: 1000,
      isCraftOrBrewGood: true,
      baseBuyMultiplier: 1.02,
      baseSellMultiplier: 0.98,
    });

    check(
      quoteHighLife.highLifeApplied &&
        quoteHighLife.effectiveSellPrice > quoteNormal.effectiveSellPrice &&
        quoteHighLife.effectiveSellPrice < quoteHighLife.effectiveBuyPrice &&
        quoteHighLife.roundTripNetSilver < 0,
      'High Life + Pilgrimage trade quote must improve artisan sell value while strictly preventing buy-sell arbitrage'
    );
    check(
      quoteExtreme.arbitrageBlocked &&
        quoteExtreme.effectiveSellPrice < quoteExtreme.effectiveBuyPrice &&
        quoteExtreme.roundTripNetSilver < 0,
      'Extreme favorable trade multipliers must be clamped by zero-arbitrage guard so round-trip silver is strictly negative'
    );
    collectText(quoteNormal.summary, quoteHighLife.summary, quoteExtreme.summary);

    // ========================================================================
    // 8. Determinism Twin Run, 32-Char Colonist ID Lossless Save (< 2.5 KB) & Dual-Input Deserializer
    // ========================================================================
    const buildTwinRun = (): RimworldIdeologyPreceptsState => {
      let s = createIdeologyPreceptsState({
        seed: 7777,
        day: 3,
        creedId: 'creed_twins_order',
        creedName: 'Twin Stars Order',
        memes: ['transhumanist', 'tunneler', 'void_worship'],
        altar: { hasAltar: true, roomTier: 'very_impressive', reliquarySlots: 3 },
        festivalStockpile: { meals: 60, wood: 300, silver: 500, teaBrew: 12 },
        colonists: [
          { id: 'col_m5k9x2p1_twin_guide01', name: 'Avery Quinn', certaintyPct: 91 },
          { id: 'col_1234567890123456789012345678', name: 'Dorian Hale', creedId: 'creed_other', creedName: 'Old Frontier', certaintyPct: 74 },
        ],
        moralGuideId: 'col_m5k9x2p1_twin_guide01',
      });
      s = performMoralConversion(s, { targetColonistId: 'col_1234567890123456789012345678', guideSocialSkill: 13 }).state;
      s = performIdeologyRitual(s, { ritualId: 'lantern_festival', participantCount: 5, moralGuidePresent: true, guideSocialSkill: 13 }).state;
      s = advanceRelicInvestigation(s, { relicId: 'solar_chalice', source: 'completed_quest', sourceRefId: 'twin_q1' }).state;
      s = stepIdeologyPreceptsDaily(s, 2);
      return s;
    };

    const twinA = buildTwinRun();
    const twinB = buildTwinRun();
    const saveTwinA = serializeIdeologyPreceptsForSave(twinA);
    const saveTwinB = serializeIdeologyPreceptsForSave(twinB);
    check(saveTwinA === saveTwinB, 'Identical seeded simulation runs must serialize to byte-identical compact saves');

    // Heavy state lossless roundtrip via BOTH JSON string AND parsed compact object!
    const heavySaveStr = serializeIdeologyPreceptsForSave(ritualState);
    heavyBytes = getIdeologyPreceptsSaveBytes(ritualState);
    check(
      heavyBytes > 0 && heavyBytes <= IDEOLOGY_SAVE_MAX_BYTES,
      `Heavy active Ideology state save must be <= ${IDEOLOGY_SAVE_MAX_BYTES} bytes (got ${heavyBytes} B)`
    );

    const fromString = deserializeIdeologyPreceptsFromSave(heavySaveStr);
    const fromObject = deserializeIdeologyPreceptsFromSave(JSON.parse(heavySaveStr));
    check(
      serializeIdeologyPreceptsForSave(fromString) === heavySaveStr &&
        serializeIdeologyPreceptsForSave(fromObject) === heavySaveStr,
      'deserializeIdeologyPreceptsFromSave must be 100% lossless for BOTH JSON string AND parsed compact object inputs'
    );

    check(
      fromString.moralGuideId === guideId24 &&
        fromString.colonists.some((c) => c.id === guideId24) &&
        fromString.colonists.some((c) => c.id === dissenterId26) &&
        fromString.creed.name === 'Radiant Horizon' &&
        fromString.creed.memes.length === 3 &&
        fromString.creed.reformsCompleted === 1 &&
        fromString.relics.solar_chalice.status === 'enshrined' &&
        fromString.relics.archon_codex.status === 'enshrined' &&
        fromString.relics.hearthstone_crown.status === 'enshrined' &&
        fromString.totalRitualsHeld === ritualState.totalRitualsHeld &&
        fromString.pilgrimageGoodwill === ritualState.pilgrimageGoodwill,
      'Reloaded heavy state must preserve 23-25 char colonist IDs, Moral Guide ID, memes, reforms, 3 relics, rituals, and goodwill losslessly'
    );

    // Duplicate clue replay remains blocked AFTER save/reload!
    const twinReloaded = deserializeIdeologyPreceptsFromSave(saveTwinA);
    const dupAfterReload = advanceRelicInvestigation(twinReloaded, {
      relicId: 'solar_chalice',
      source: 'completed_quest',
      sourceRefId: 'twin_q1',
    });
    check(!dupAfterReload.result.ok, 'Clue duplicate-replay guard must persist losslessly across save/reload');

    // Worst-case MAX CAPACITY stress test: 16 colonists with 24..32-char uid('col') IDs!
    let maxCapState = createIdeologyPreceptsState({
      seed: 9999,
      day: 45,
      creedId: 'creed_maximum_frontier_charter01',
      creedName: 'Sanctum of Eternal Frontier',
      memes: ['transhumanist', 'raider', 'void_worship'],
      altar: { hasAltar: true, hasIdeogram: true, roomTier: 'unbelievably_impressive', reliquarySlots: 3 },
      festivalStockpile: { meals: 250, wood: 900, silver: 4000, teaBrew: 40 },
    });

    const expected32Ids: string[] = [];
    for (let i = 1; i <= MAX_TRACKED_COLONISTS; i += 1) {
      const id = i % 2 === 0
        ? `col_m5k9x2p1_settler_${String(i).padStart(2, '0')}_abcdefg` // 31 chars
        : `col_1234567890123456789012345_${String(i).padStart(2, '0')}`; // 32 chars exact!
      expected32Ids.push(id);
      maxCapState = registerIdeologyColonist(maxCapState, {
        id,
        name: `Frontier Settler ${i}`,
        creedId: i <= 12 ? maxCapState.creed.id : `creed_rival_faction_${i % 3}`,
        creedName: i <= 12 ? maxCapState.creed.name : `Rival Creed ${i % 3}`,
        certaintyPct: 55 + i,
      });
    }
    maxCapState = assignMoralGuide(maxCapState, expected32Ids[0]).state;
    for (const rid of SACRED_RELIC_IDS) {
      for (let c = 1; c <= 3; c += 1) {
        maxCapState = advanceRelicInvestigation(maxCapState, {
          relicId: rid,
          source: 'ancient_vault',
          sourceRefId: `maxcap_${rid}_${c}`,
        }).state;
      }
      maxCapState = recoverSacredRelic(maxCapState, { relicId: rid, expeditionPower: 120, autoEnshrine: true }).state;
    }
    for (const ritualId of RITUAL_IDS) {
      maxCapState = performIdeologyRitual(maxCapState, {
        ritualId,
        participantCount: 6,
        moralGuidePresent: true,
        guideSocialSkill: 18,
      }).state;
    }

    const maxCapSaveStr = serializeIdeologyPreceptsForSave(maxCapState);
    maxCapBytes = getIdeologyPreceptsSaveBytes(maxCapState);
    const maxCapReloaded = deserializeIdeologyPreceptsFromSave(maxCapSaveStr);
    const maxCapFromObj = deserializeIdeologyPreceptsFromSave(JSON.parse(maxCapSaveStr));

    check(
      maxCapBytes <= IDEOLOGY_SAVE_MAX_BYTES,
      `Max-capacity 16-colonist (31-32 char IDs) + 3 relics + 5 rituals save MUST stay <= ${IDEOLOGY_SAVE_MAX_BYTES} B (got ${maxCapBytes} B)`
    );
    check(
      maxCapReloaded.colonists.length === MAX_TRACKED_COLONISTS &&
        expected32Ids.every((id) => maxCapReloaded.colonists.some((c) => c.id === id)) &&
        expected32Ids.every((id) => maxCapFromObj.colonists.some((c) => c.id === id)) &&
        maxCapReloaded.moralGuideId === expected32Ids[0],
      'ALL 16 colonist IDs (31-32 chars) and 32-char Moral Guide ID must survive max-capacity save/reload with ZERO truncation'
    );
    check(
      sanitizeId('col_1234567890123456789012345678', 'fallback', 32) === 'col_1234567890123456789012345678',
      'sanitizeId must preserve exact 32-char uid-style IDs'
    );

    // Malformed save resilience
    const corruptA = deserializeIdeologyPreceptsFromSave('{not valid json');
    const corruptB = deserializeIdeologyPreceptsFromSave(null);
    const corruptC = deserializeIdeologyPreceptsFromSave(12345);
    check(
      corruptA.version === 1 && corruptB.version === 1 && corruptC.version === 1,
      'Corrupted or non-object save payloads must fall back gracefully to clean default state'
    );

    // ========================================================================
    // 9. Plain-English Telemetry Digest & Zero Raw snake_case Audit
    // ========================================================================
    const digest = getIdeologyPreceptsDigest(ritualState);
    check(
      digest.headline.includes('Radiant Horizon') &&
        digest.enshrinedRelicCount === 3 &&
        digest.memeLabels.length === 3 &&
        digest.preceptLines.length === 12 &&
        digest.relicLines.length === 3 &&
        digest.colonistLines.length === ritualState.colonists.length,
      'Plain-English digest must report creed, 3 memes, 12 precepts, 3 relics, and full colonist roster'
    );

    // Also test digest alerts on a Raider + Tree Connection colony with dissenter & missing Altar
    let alertState = createIdeologyPreceptsState({
      day: 15,
      creedName: 'Wild Raiders',
      memes: ['raider', 'tree_connection'],
      altar: { hasAltar: false, hasIdeogram: false },
      colonists: [
        { id: 'col_alert_01', name: 'Vera Holt' },
        { id: 'col_alert_02', name: 'Jules Park', creedId: 'creed_other', creedName: 'Peaceful Pact', certaintyPct: 70 },
      ],
    });
    alertState = recordColonyIdeologyEvent(alertState, { type: 'trees_cut', count: 8 });
    const alertDigest = getIdeologyPreceptsDigest(alertState);
    check(
      alertDigest.alerts.some((a) => a.includes('dissenting')) &&
        alertDigest.alerts.some((a) => a.includes('No Altar')) &&
        alertDigest.alerts.some((a) => a.includes('Raider')) &&
        alertDigest.alerts.some((a) => a.includes('Mass tree cutting')),
      'Digest alerts must clearly surface dissenters, missing Altar, Raider restlessness, and Tree Connection logging grief'
    );

    // Collect EVERY user-facing catalog, digest, and result string for zero snake_case audit
    const allUserFacing: string[] = [
      ...collectedUserFacingStrings,
      digest.headline,
      digest.creedSummary,
      digest.conversionSummary,
      digest.altarRitualSummary,
      digest.relicHuntSummary,
      ...digest.memeLabels,
      ...digest.preceptLines,
      ...digest.colonistLines,
      ...digest.relicLines,
      ...digest.alerts,
      ...digest.recentChronicle,
      alertDigest.headline,
      ...alertDigest.alerts,
      ...IDEOLOGY_MEME_IDS.flatMap((id) => [
        IDEOLOGY_MEME_CATALOG[id].label,
        IDEOLOGY_MEME_CATALOG[id].tagline,
        IDEOLOGY_MEME_CATALOG[id].description,
      ]),
      ...PRECEPT_IDS.flatMap((id) => [
        PRECEPT_CATALOG[id].label,
        PRECEPT_CATALOG[id].description,
        ...Object.values(PRECEPT_CATALOG[id].stanceLabels),
      ]),
      ...RITUAL_IDS.flatMap((id) => [
        RITUAL_CATALOG[id].label,
        RITUAL_CATALOG[id].description,
      ]),
      ...RITUAL_OUTCOME_TIERS.flatMap((t) => [
        RITUAL_OUTCOME_CATALOG[t].label,
        RITUAL_OUTCOME_CATALOG[t].description,
      ]),
      ...SACRED_RELIC_IDS.flatMap((id) => [
        SACRED_RELIC_CATALOG[id].label,
        SACRED_RELIC_CATALOG[id].title,
        SACRED_RELIC_CATALOG[id].description,
      ]),
      ...RELIC_STATUSES.map((s) => RELIC_STATUS_LABELS[s]),
      ...RELIC_CLUE_SOURCES.map((s) => RELIC_CLUE_SOURCE_LABELS[s]),
      ...ROOM_IMPRESSIVENESS_TIERS.map((t) => ROOM_IMPRESSIVENESS_LABELS[t]),
    ];

    const snakeLeaks = allUserFacing.filter((txt) => SNAKE_CASE_REGEX.test(txt));
    check(
      snakeLeaks.length === 0,
      `0 raw snake_case allowed in user-facing labels, digest, and chronicle (leaked: ${snakeLeaks.slice(0, 4).join(' | ')})`
    );

    const sanitized = sanitizePlainEnglishLabel('void_worship_solar_chalice', 'Fallback');
    check(
      sanitized === 'Void Worship Solar Chalice' && !SNAKE_CASE_REGEX.test(sanitized),
      `sanitizePlainEnglishLabel must cleanly convert snake_case to plain English (got "${sanitized}")`
    );

    // ========================================================================
    // 10. Static Determinism & Purity Audit (0 Math.random(), 0 UI/Bridge Imports)
    // ========================================================================
    const srcPath = path.resolve(process.cwd(), 'src/game/systems/rimworldIdeologyPrecepts.ts');
    const srcText = fs.readFileSync(srcPath, 'utf8');
    const forbiddenRng = ['Math', 'random'].join('.');
    const forbiddenBridge = ['liveRuntime', 'Bridge'].join('');
    check(!srcText.includes(forbiddenRng), 'Static audit: 0 Math.random() allowed in rimworldIdeologyPrecepts.ts');
    check(!srcText.includes(forbiddenBridge), 'Static audit: 0 runtime-bridge imports in standalone core');
    check(
      !srcText.includes("from 'react'") && !srcText.includes('from "react"'),
      'Static audit: 0 React/UI imports in standalone core'
    );
    check(
      derivePreceptsFromMemes(['transhumanist', 'tunneler', 'void_worship']).bionics_stance === 'demanded',
      'derivePreceptsFromMemes must be pure and directly callable'
    );
  } finally {
    Math.random = originalRandom;
  }

  const passed = failures.length === 0;
  const summary = passed
    ? `${assertions} assertions passed (8 Memes + Transhumanist/Flesh Purity conflict & max-3 guards, all 12 Precepts mood/work/research/mining/combat + Raider >12d restlessness + Flesh Purity -8/+5, Moral Guide Certainty conversion + 3d cooldown + real resistance, all 5 Altar rituals Awful..Unforgettable + 6d cooldown + real supply costs, 3 Sacred Relic 3-clue hunts + unnerfed guardians + Reliquary +10% quality/+8 goodwill, zero trade arbitrage, zero enemy nerfs, 32-char colonist ID lossless save ${heavyBytes}B / max-cap ${maxCapBytes}B <= 2560B, 0 Math.random, 0 raw snake_case)`
    : `${failures.length}/${assertions} assertions failed: ${failures.slice(0, 6).join(' | ')}`;

  return { passed, assertions, summary };
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1] && process.argv[1].includes('wave64IdeologyPreceptsCore'));

if (isDirectRun) {
  const res = runWave64IdeologyPreceptsCoreTests();
  console.log(`${res.passed ? 'PASS' : 'FAIL'} [wave64IdeologyPreceptsCore]: ${res.summary}`);
  if (!res.passed) {
    process.exit(1);
  }
}
