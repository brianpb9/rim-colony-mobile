import fs from 'node:fs';
import path from 'node:path';
import {
  COLONIST_ID_MAX_LEN,
  CROWN_NEURAL_HEAT_BONUS,
  ENEMY_BASE_STAT_MULTIPLIER,
  GOLD_PER_HONOR,
  HONOR_PER_RELIC,
  IMPERIAL_FOOD_DROP_MEALS,
  IMPERIAL_PERMIT_CATALOG,
  IMPERIAL_PERMIT_COOLDOWN_DAYS,
  IMPERIAL_PERMIT_IDS,
  IMPERIAL_QUEST_DIFFICULTIES,
  IMPERIAL_QUEST_HONOR_REWARDS,
  IMPERIAL_TITLE_CATALOG,
  IMPERIAL_TITLE_IDS,
  MAX_ROYALTY_COLONISTS,
  MEDITATION_FOCUS_CATALOG,
  MEDITATION_FOCUS_TYPES,
  NOBLE_APPAREL_CATALOG,
  NOBLE_APPAREL_IDS,
  PRESTIGE_ARMOR_NEURAL_HEAT_BONUS,
  PSYCAST_CATALOG,
  PSYCAST_DAILY_HEAT_DISSIPATION,
  PSYCAST_IDS,
  PSYCHIC_COMA_MAX_DAYS,
  PSYCHIC_COMA_MIN_DAYS,
  PSYCHIC_COMA_MOOD_PENALTY,
  ROYALTY_PSYCASTS_SAVE_MAX_BYTES,
  SILVER_PER_HONOR,
  awardImperialHonor,
  callImperialPermit,
  castTacticalPsycast,
  classifyRoomImpressivenessLabel,
  computeMaxNeuralHeat,
  conductBestowingCeremony,
  createRimworldRoyaltyPsycastsState,
  deserializeRoyaltyPsycastsFromSave,
  dissipateNeuralHeat,
  evaluateImperialPermitEconomics,
  evaluateNobleCourtExpectations,
  evaluateTributeConversion,
  getNextImperialTitle,
  getRoyaltyPsycastsDigest,
  getRoyaltyPsycastsSaveBytes,
  meditateForPsyfocus,
  registerRoyaltyColonist,
  sanitizePlainEnglishLabel,
  serializeRoyaltyPsycastsForSave,
  stepRoyaltyPsycastsDaily,
  updateNobleCourtExpectations,
  type ImperialPermitId,
  type ImperialTitleId,
  type MeditationFocusType,
  type PsycastId,
  type RimworldRoyaltyPsycastsState,
} from '../src/game/systems/rimworldRoyaltyPsycasts';

const SNAKE_CASE_REGEX = /\b[a-z]+_[a-z0-9_]+\b/;

function buildFullySatisfiedCourt(title: ImperialTitleId) {
  const spec = IMPERIAL_TITLE_CATALOG[title];
  return {
    throneRoomImpressiveness: spec.minThroneImpressiveness + 2,
    throneRoomAreaTiles: spec.minThroneAreaTiles + 4,
    hasThrone: true,
    bedroomImpressiveness: spec.minBedroomImpressiveness + 2,
    bedroomAreaTiles: spec.minBedroomAreaTiles + 4,
    hasRoyalBed: true,
    wearingCrown: true,
    wearingPrestigeArmor: spec.requiredApparel.includes('prestige_armor'),
  };
}

export function runWave64RoyaltyPsycastsCoreTests(): {
  passed: boolean;
  assertions: number;
  summary: string;
} {
  let assertions = 0;
  const failures: string[] = [];

  const check = (cond: boolean, message: string): void => {
    assertions += 1;
    if (!cond) {
      failures.push(message);
    }
  };

  let heavyBytes = 0;
  let maxCapBytes = 0;

  const originalRandom = Math.random;
  Math.random = () => {
    throw new Error('Determinism violation: non-seeded RNG invoked during Royalty Psycasts test');
  };

  try {
    // ========================================================================
    // 1. Catalog & Constant Integrity
    // ========================================================================
    check(
      IMPERIAL_TITLE_IDS.length === 6 &&
        IMPERIAL_TITLE_IDS.join(',') === 'yeoman,acolyte,knight,praetor,baron,count',
      'Exactly 6 Imperial titles in exact ascending order: yeoman -> count'
    );
    check(
      NOBLE_APPAREL_IDS.length === 2 &&
        NOBLE_APPAREL_IDS.includes('crown') &&
        NOBLE_APPAREL_IDS.includes('prestige_armor'),
      'Both required noble apparel pieces (crown & prestige_armor) must be defined'
    );
    check(
      MEDITATION_FOCUS_TYPES.length === 5 &&
        MEDITATION_FOCUS_TYPES.join(',') === 'throne,anima_tree,artistic,morbid,natural',
      'All 5 authentic Meditation Focus types must be registered'
    );
    check(
      PSYCAST_IDS.length === 8 &&
        PSYCAST_IDS.join(',') ===
          'burden,stun,waterskip,beckon,smokepop,skip_teleport,invisibility,berserk_pulse',
      'All 8 authentic Tactical Psycasts must be registered'
    );
    check(
      IMPERIAL_PERMIT_IDS.length === 3 &&
        IMPERIAL_PERMIT_IDS.includes('imperial_food_drop') &&
        IMPERIAL_PERMIT_IDS.includes('call_janissary_squad') &&
        IMPERIAL_PERMIT_IDS.includes('orbital_salvo'),
      'All 3 Imperial Permits must be registered'
    );
    check(
      COLONIST_ID_MAX_LEN === 32,
      `Colonist ID max length must be 32 chars, got ${COLONIST_ID_MAX_LEN}`
    );
    check(
      ROYALTY_PSYCASTS_SAVE_MAX_BYTES === 2560,
      `Save budget must be 2560 bytes (< 2.5 KB), got ${ROYALTY_PSYCASTS_SAVE_MAX_BYTES}`
    );
    check(
      ENEMY_BASE_STAT_MULTIPLIER === 1.0,
      'Enemy base stat multiplier must remain 1.0 (zero enemy nerfs)'
    );

    // Monotonic title requirements, mood ranges (-4..-12 discontent, +6..+14 majesty), Psylink 1..6
    let prevCumHonor = 0;
    let prevThroneImpr = 0;
    let prevMajesty = 0;
    let prevDiscontent = 0;
    let prevMedBonus = 0;
    let monotonicOk = true;
    for (let i = 0; i < IMPERIAL_TITLE_IDS.length; i += 1) {
      const id = IMPERIAL_TITLE_IDS[i];
      const spec = IMPERIAL_TITLE_CATALOG[id];
      if (
        spec.rankIndex !== i + 1 ||
        spec.psylinkLevel !== i + 1 ||
        spec.cumulativeHonor <= prevCumHonor ||
        spec.minThroneImpressiveness <= prevThroneImpr ||
        spec.satisfiedRoyalMajestyMood <= prevMajesty ||
        spec.unmetThroneMoodPenalty >= prevDiscontent ||
        spec.throneMeditationBonusPct <= prevMedBonus
      ) {
        monotonicOk = false;
      }
      prevCumHonor = spec.cumulativeHonor;
      prevThroneImpr = spec.minThroneImpressiveness;
      prevMajesty = spec.satisfiedRoyalMajestyMood;
      prevDiscontent = spec.unmetThroneMoodPenalty;
      prevMedBonus = spec.throneMeditationBonusPct;
    }
    check(
      monotonicOk &&
        IMPERIAL_TITLE_CATALOG.yeoman.unmetThroneMoodPenalty === -4 &&
        IMPERIAL_TITLE_CATALOG.count.unmetThroneMoodPenalty === -12 &&
        IMPERIAL_TITLE_CATALOG.yeoman.satisfiedRoyalMajestyMood === 6 &&
        IMPERIAL_TITLE_CATALOG.count.satisfiedRoyalMajestyMood === 14,
      'All 6 titles must scale monotonically with -4..-12 Royal Discontent and +6..+14 Royal Majesty'
    );

    check(
      PSYCAST_CATALOG.burden.minPsylinkLevel === 1 &&
        PSYCAST_CATALOG.stun.minPsylinkLevel === 1 &&
        PSYCAST_CATALOG.waterskip.minPsylinkLevel === 2 &&
        PSYCAST_CATALOG.beckon.minPsylinkLevel === 2 &&
        PSYCAST_CATALOG.smokepop.minPsylinkLevel === 3 &&
        PSYCAST_CATALOG.skip_teleport.minPsylinkLevel === 4 &&
        PSYCAST_CATALOG.invisibility.minPsylinkLevel === 5 &&
        PSYCAST_CATALOG.berserk_pulse.minPsylinkLevel === 6,
      'All 8 tactical psycasts must map to authentic Psylink Levels 1..6'
    );
    check(
      IMPERIAL_PERMIT_CATALOG.imperial_food_drop.requiredTitle === 'knight' &&
        IMPERIAL_PERMIT_CATALOG.call_janissary_squad.requiredTitle === 'praetor' &&
        IMPERIAL_PERMIT_CATALOG.orbital_salvo.requiredTitle === 'baron' &&
        IMPERIAL_PERMIT_COOLDOWN_DAYS === 45,
      'All 3 Imperial Permits must unlock at Knight/Praetor/Baron with 45-day cooldowns'
    );
    check(
      classifyRoomImpressivenessLabel(10) === 'Awful' &&
        classifyRoomImpressivenessLabel(36) === 'Mediocre' &&
        classifyRoomImpressivenessLabel(64) === 'Slightly Impressive' &&
        classifyRoomImpressivenessLabel(90) === 'Unbelievably Impressive',
      'Room impressiveness tier labels must align with RimWorld 0..100 scale'
    );

    // ========================================================================
    // 2. Imperial Honor Tribute & Verified Quests (Zero Freebies & Zero Arbitrage)
    // ========================================================================
    const colAurelia = 'col_1767063541234_aurelia_000001'; // 32 chars exact!
    const colVoss = 'col_m5k9p2q8_voss_024'; // 21 chars (real uid('col') range)
    const colMira = 'col_9988776655443322_mira_03'; // 28 chars
    check(colAurelia.length === 32, `Primary colonist ID must be 32 chars, got ${colAurelia.length}`);

    let state = createRimworldRoyaltyPsycastsState({
      seed: 6402,
      day: 1,
      colonists: [
        { id: colAurelia, name: 'Aurelia' },
        { id: colVoss, name: 'Voss' },
      ],
    });
    const initialSnapshot = serializeRoyaltyPsycastsForSave(state);

    // Zero-freebie rejections
    const zeroSilver = awardImperialHonor(state, {
      colonistId: colAurelia,
      source: 'tribute_silver',
      amount: 0,
    });
    check(
      !zeroSilver.result.ok && zeroSilver.result.honorGained === 0,
      'Zero silver tribute must be rejected with 0 Honor'
    );

    const partialSilver = awardImperialHonor(state, {
      colonistId: colAurelia,
      source: 'tribute_silver',
      amount: SILVER_PER_HONOR - 1,
    });
    check(
      !partialSilver.result.ok &&
        partialSilver.result.honorGained === 0 &&
        partialSilver.result.remainderReturned === SILVER_PER_HONOR - 1,
      'Partial silver below 250 must never round up to free Honor'
    );

    const partialGold = awardImperialHonor(state, {
      colonistId: colAurelia,
      source: 'tribute_gold',
      amount: GOLD_PER_HONOR - 1,
    });
    check(
      !partialGold.result.ok && partialGold.result.honorGained === 0,
      'Partial gold below 25 must be rejected with 0 Honor'
    );

    const noCollector = awardImperialHonor(state, {
      colonistId: colAurelia,
      source: 'tribute_silver',
      amount: 1000,
      tributeCollectorPresent: false,
    });
    check(
      !noCollector.result.ok && noCollector.result.honorGained === 0,
      'Tribute must be rejected when no Tribute Collector is visiting'
    );

    const incompleteQuest = awardImperialHonor(state, {
      colonistId: colAurelia,
      source: 'imperial_quest',
      questId: 'imp_q_01',
      questTitle: 'Escort Stellarch Envoy',
      questDifficulty: 'major',
      questCompleted: false,
    });
    check(
      !incompleteQuest.result.ok && incompleteQuest.result.honorGained === 0,
      'Uncompleted Imperial quest must award 0 Honor'
    );

    // Immutability check on rejected calls
    check(
      serializeRoyaltyPsycastsForSave(state) === initialSnapshot,
      'State must remain strictly immutable across pure function calls'
    );

    // Valid Silver tribute (1350 silver -> 5 Honor, 1250 spent, 100 remainder)
    const silverPay = awardImperialHonor(state, {
      colonistId: colAurelia,
      source: 'tribute_silver',
      amount: 1350,
    });
    check(
      silverPay.result.ok &&
        silverPay.result.honorGained === 5 &&
        silverPay.result.resourceSpent === 1250 &&
        silverPay.result.remainderReturned === 100 &&
        silverPay.result.silverEquivalentValue === 1250,
      '1350 Silver tribute must yield exact 5 Honor, 1250 spent, 100 remainder'
    );
    state = silverPay.state;

    // Valid Gold tribute (110 gold -> 4 Honor, 100 spent, 10 remainder)
    const goldPay = awardImperialHonor(state, {
      colonistId: colAurelia,
      source: 'tribute_gold',
      amount: 110,
    });
    check(
      goldPay.result.ok &&
        goldPay.result.honorGained === 4 &&
        goldPay.result.resourceSpent === 100 &&
        goldPay.result.remainderReturned === 10 &&
        goldPay.result.honorTotal === 9,
      '110 Gold tribute must yield exact 4 Honor (total 9) with 10 Gold remainder'
    );
    state = goldPay.state;

    // Valid Relic tribute (2 relics -> 8 Honor, zero arbitrage)
    const relicPay = awardImperialHonor(state, {
      colonistId: colAurelia,
      source: 'tribute_relic',
      amount: 2,
    });
    check(
      relicPay.result.ok &&
        relicPay.result.honorGained === 2 * HONOR_PER_RELIC &&
        relicPay.result.honorTotal === 17,
      '2 Ancient Relics must grant exact 8 Honor (total 17)'
    );
    state = relicPay.state;

    // Tribute quotes zero arbitrage verification
    const qSilver = evaluateTributeConversion('silver', 1000);
    const qGold = evaluateTributeConversion('gold', 100);
    const qRelic = evaluateTributeConversion('relic', 2);
    check(
      qSilver.arbitrageSafe &&
        qGold.arbitrageSafe &&
        qRelic.arbitrageSafe &&
        qSilver.effectiveSilverPerHonor === SILVER_PER_HONOR &&
        qGold.effectiveSilverPerHonor >= SILVER_PER_HONOR &&
        qRelic.effectiveSilverPerHonor >= SILVER_PER_HONOR,
      'Silver, Gold, and Relic tribute rates must enforce strict zero conversion arbitrage'
    );

    // Valid completed Imperial Quest + duplicate quest claim guard
    const questOk = awardImperialHonor(state, {
      colonistId: colAurelia,
      source: 'imperial_quest',
      questId: 'imp-quest-01',
      questTitle: 'Defend Imperial Shuttle',
      questDifficulty: 'royal_decree',
      questCompleted: true,
    });
    check(
      questOk.result.ok &&
        questOk.result.honorGained === IMPERIAL_QUEST_HONOR_REWARDS.royal_decree &&
        questOk.result.honorTotal === 25,
      'Completed Royal Decree Imperial quest must award exact 8 Honor (total 25)'
    );
    state = questOk.state;

    const dupQuest = awardImperialHonor(state, {
      colonistId: colAurelia,
      source: 'imperial_quest',
      questId: 'imp-quest-01',
      questTitle: 'Defend Imperial Shuttle',
      questDifficulty: 'royal_decree',
      questCompleted: true,
    });
    check(
      !dupQuest.result.ok && dupQuest.result.honorGained === 0,
      'Duplicate Imperial quest claim must be blocked (zero infinite Honor exploit)'
    );

    // Verify all 4 Imperial quest difficulties
    check(
      IMPERIAL_QUEST_DIFFICULTIES.every((d) => IMPERIAL_QUEST_HONOR_REWARDS[d] >= 2 && IMPERIAL_QUEST_HONOR_REWARDS[d] <= 8),
      'All 4 Imperial quest difficulties must have bounded positive Honor rewards'
    );

    // ========================================================================
    // 3. 6 Imperial Titles, Bestowing Ceremonies & Throne/Bedroom/Apparel Expectations
    // ========================================================================
    // Ceremony denied when Bestower not present
    const noBestower = conductBestowingCeremony(state, {
      colonistId: colAurelia,
      bestowerPresent: false,
    });
    check(!noBestower.result.ok, 'Bestowing Ceremony must fail when Bestower is not present');

    // Ceremony denied for Voss (0 Honor)
    const vossNoHonor = conductBestowingCeremony(state, { colonistId: colVoss });
    check(
      !vossNoHonor.result.ok && vossNoHonor.result.newTitle === 'none',
      'Bestowing Ceremony must reject colonist with insufficient Honor (zero freebies)'
    );

    // Award enough real paid Honor to Aurelia via Tribute Collector to reach Count (needs 66 total, already has 25 -> add 41+ -> 12500 silver = 50 Honor -> 75 total)
    const bigTribute = awardImperialHonor(state, {
      colonistId: colAurelia,
      source: 'tribute_silver',
      amount: 12500,
    });
    check(
      bigTribute.result.ok && bigTribute.result.honorGained === 50 && bigTribute.result.honorTotal === 75,
      'Paid 12500 Silver tribute must yield 50 Honor (75 total for full Count progression + spare Honor)'
    );
    state = bigTribute.state;

    // Ascend sequentially through ALL 6 titles, testing BOTH unmet Royal Discontent AND satisfied Royal Majesty at EVERY SINGLE RANK!
    const expectedNewSpellsByRank: Record<ImperialTitleId, PsycastId[]> = {
      yeoman: ['burden', 'stun'],
      acolyte: ['waterskip', 'beckon'],
      knight: ['smokepop'],
      praetor: ['skip_teleport'],
      baron: ['invisibility'],
      count: ['berserk_pulse'],
    };
    const expectedNewPermitByRank: Record<ImperialTitleId, ImperialPermitId | null> = {
      yeoman: null,
      acolyte: null,
      knight: 'imperial_food_drop',
      praetor: 'call_janissary_squad',
      baron: 'orbital_salvo',
      count: null,
    };

    const collectedSummaries: string[] = [
      silverPay.result.summary,
      goldPay.result.summary,
      relicPay.result.summary,
      questOk.result.summary,
      dupQuest.result.summary,
      noBestower.result.summary,
      vossNoHonor.result.summary,
    ];

    let rankCursor: 'none' | ImperialTitleId = 'none';
    for (const targetTitle of IMPERIAL_TITLE_IDS) {
      check(
        getNextImperialTitle(rankCursor) === targetTitle,
        `Next title after ${rankCursor} must be ${targetTitle}`
      );
      const spec = IMPERIAL_TITLE_CATALOG[targetTitle];

      // Before upgrading Throne Room -> conduct ceremony -> verify exact Royal Discontent!
      const stripCourt = updateNobleCourtExpectations(state, {
        colonistId: colAurelia,
        hasThrone: false,
        throneRoomImpressiveness: 10,
        throneRoomAreaTiles: 8,
        bedroomImpressiveness: 10,
        bedroomAreaTiles: 8,
        hasRoyalBed: false,
        wearingCrown: false,
        wearingPrestigeArmor: false,
      });
      state = stripCourt.state;

      const cer = conductBestowingCeremony(state, { colonistId: colAurelia });
      collectedSummaries.push(cer.result.summary);
      check(
        cer.result.ok &&
          cer.result.newTitle === targetTitle &&
          cer.result.honorSpent === spec.honorCost &&
          cer.result.newPsylinkLevel === spec.psylinkLevel &&
          cer.result.newlyUnlockedPsycasts.join(',') === expectedNewSpellsByRank[targetTitle].join(',') &&
          cer.result.newlyUnlockedPermit === expectedNewPermitByRank[targetTitle],
        `Bestowing Ceremony for ${targetTitle} must spend ${spec.honorCost} Honor, set Psylink Lv ${spec.psylinkLevel}, and unlock tier spells/permits`
      );
      state = cer.state;

      const unmetEval = evaluateNobleCourtExpectations(
        state.colonists.find((c) => c.id === colAurelia)!
      );
      check(
        !unmetEval.throneRoomSatisfied &&
          !unmetEval.bedroomSatisfied &&
          !unmetEval.apparelSatisfied &&
          unmetEval.throneRoomMoodDelta === spec.unmetThroneMoodPenalty &&
          unmetEval.bedroomMoodDelta === spec.unmetBedroomMoodPenalty &&
          unmetEval.apparelMoodDelta === spec.unmetApparelMoodPenalty &&
          unmetEval.throneMeditationBonusPct === 0 &&
          unmetEval.statusLabel === 'Royal Discontent',
        `Unmet ${targetTitle} court must apply exact ${spec.unmetThroneMoodPenalty} Throne Discontent, bedroom/apparel penalties, and 0% throne meditation`
      );

      // Satisfy Throne Room, Bedroom & Required Noble Apparel -> verify exact Royal Majesty + Meditation Bonus!
      const satisfy = updateNobleCourtExpectations(state, {
        colonistId: colAurelia,
        ...buildFullySatisfiedCourt(targetTitle),
      });
      collectedSummaries.push(satisfy.result.summary);
      state = satisfy.state;
      const metEval = satisfy.result.evaluation!;
      check(
        satisfy.result.ok &&
          metEval.throneRoomSatisfied &&
          metEval.bedroomSatisfied &&
          metEval.apparelSatisfied &&
          metEval.missingApparel.length === 0 &&
          metEval.throneRoomMoodDelta === spec.satisfiedRoyalMajestyMood &&
          metEval.totalRoyaltyMoodDelta === spec.satisfiedRoyalMajestyMood &&
          metEval.throneMeditationBonusPct === spec.throneMeditationBonusPct &&
          metEval.statusLabel === 'Royal Majesty',
        `Satisfied ${targetTitle} court must grant exact +${spec.satisfiedRoyalMajestyMood} Royal Majesty and +${spec.throneMeditationBonusPct}% Throne Meditation`
      );

      rankCursor = targetTitle;
    }

    // Check remaining Honor after ascending all 6 titles: 75 - 66 = 9 Honor
    const aureliaAfterCount = state.colonists.find((c) => c.id === colAurelia)!;
    check(
      aureliaAfterCount.title === 'count' &&
        aureliaAfterCount.honor === 9 &&
        aureliaAfterCount.lifetimeHonorSpent === 66 &&
        aureliaAfterCount.psylinkLevel === 6 &&
        aureliaAfterCount.unlockedPsycasts.length === 8,
      'Count Aurelia must have spent 66 Honor, hold 9 remaining, Psylink Lv 6, and all 8 psycasts unlocked'
    );

    // Verify cannot ascend beyond Count
    const beyondCount = conductBestowingCeremony(state, { colonistId: colAurelia });
    check(
      !beyondCount.result.ok && beyondCount.result.newTitle === 'count',
      'Cannot conduct Bestowing Ceremony beyond Count rank'
    );

    // Verify Noble Apparel neural heat bonus math
    check(
      computeMaxNeuralHeat(6, 1.0, false, false) === 120 &&
        computeMaxNeuralHeat(6, 1.0, true, false) === 120 + CROWN_NEURAL_HEAT_BONUS &&
        computeMaxNeuralHeat(6, 1.0, true, true) ===
          120 + CROWN_NEURAL_HEAT_BONUS + PRESTIGE_ARMOR_NEURAL_HEAT_BONUS,
      'Imperial Crown (+5) and Prestige Armor (+15) must authentically increase max Neural Heat'
    );

    // Verify Praetor+ explicitly requires Prestige Armor (missing Prestige Armor causes Royal Discontent)
    const missingArmor = updateNobleCourtExpectations(state, {
      colonistId: colAurelia,
      wearingPrestigeArmor: false,
    });
    check(
      missingArmor.result.ok &&
        !missingArmor.result.evaluation!.apparelSatisfied &&
        missingArmor.result.evaluation!.missingApparel.includes('prestige_armor') &&
        missingArmor.result.evaluation!.apparelMoodDelta ===
          IMPERIAL_TITLE_CATALOG.count.unmetApparelMoodPenalty,
      'Removing Prestige Armor from a Count must trigger unmet apparel penalty'
    );

    // ========================================================================
    // 4. All 5 Meditation Focus Types, Psyfocus (0..100) & Neural Heat Cooling
    // ========================================================================
    // Reject non-psycaster Voss
    const vossMedFail = meditateForPsyfocus(state, {
      colonistId: colVoss,
      focusType: 'natural',
      hours: 2,
    });
    check(
      !vossMedFail.result.ok && vossMedFail.result.psyfocusGained === 0,
      'Colonist without Psylink must not gain Psyfocus from meditation'
    );

    // Reject zero hours (zero freebies)
    const zeroHoursMed = meditateForPsyfocus(state, {
      colonistId: colAurelia,
      focusType: 'throne',
      hours: 0,
    });
    check(
      !zeroHoursMed.result.ok && zeroHoursMed.result.psyfocusGained === 0,
      'Zero-hour meditation must be rejected with 0 Psyfocus'
    );

    // Compare Throne Meditation in satisfied Count Throne Room (+50% boost) vs no throne
    const throneBoosted = meditateForPsyfocus(state, {
      colonistId: colAurelia,
      focusType: 'throne',
      hours: 2,
    });
    collectedSummaries.push(throneBoosted.result.summary);
    const noThroneState = updateNobleCourtExpectations(state, {
      colonistId: colAurelia,
      hasThrone: false,
    }).state;
    const throneUnmet = meditateForPsyfocus(noThroneState, {
      colonistId: colAurelia,
      focusType: 'throne',
      hours: 2,
    });
    check(
      throneBoosted.result.ok &&
        throneBoosted.result.throneBonusPct === 50 &&
        throneBoosted.result.psyfocusGained > throneUnmet.result.psyfocusGained * 2,
      'Satisfied Count Throne Room must strongly boost Throne Meditation (+50% bonus) over unmet room'
    );

    // Test Anima Tree: nature shrines boost vs nearby artificial buildings penalty!
    const animaPure = meditateForPsyfocus(state, {
      colonistId: colAurelia,
      focusType: 'anima_tree',
      hours: 2,
      animaShrinesCount: 4,
      artificialStructuresNearby: 0,
    });
    const animaPolluted = meditateForPsyfocus(state, {
      colonistId: colAurelia,
      focusType: 'anima_tree',
      hours: 2,
      animaShrinesCount: 0,
      artificialStructuresNearby: 5,
    });
    collectedSummaries.push(animaPure.result.summary);
    check(
      animaPure.result.ok &&
        animaPolluted.result.ok &&
        animaPure.result.effectiveRatePerHour > animaPolluted.result.effectiveRatePerHour * 1.5,
      'Anima Tree meditation must be boosted by shrines and penalized by nearby artificial structures'
    );

    // Test Artistic Sculpture focus scaling with beauty
    const artMaster = meditateForPsyfocus(state, {
      colonistId: colAurelia,
      focusType: 'artistic',
      hours: 2,
      artBeautyScore: 95,
    });
    const artPlain = meditateForPsyfocus(state, {
      colonistId: colAurelia,
      focusType: 'artistic',
      hours: 2,
      artBeautyScore: 10,
    });
    collectedSummaries.push(artMaster.result.summary);
    check(
      artMaster.result.ok &&
        artMaster.result.effectiveRatePerHour > artPlain.result.effectiveRatePerHour,
      'Artistic meditation must scale positively with sculpture beauty'
    );

    // Test Morbid Sarcophagus focus scaling with sarcophagi count
    const morbidVault = meditateForPsyfocus(state, {
      colonistId: colAurelia,
      focusType: 'morbid',
      hours: 2,
      sarcophagiCount: 5,
    });
    const morbidSingle = meditateForPsyfocus(state, {
      colonistId: colAurelia,
      focusType: 'morbid',
      hours: 2,
      sarcophagiCount: 1,
    });
    collectedSummaries.push(morbidVault.result.summary);
    check(
      morbidVault.result.ok &&
        morbidVault.result.effectiveRatePerHour > morbidSingle.result.effectiveRatePerHour,
      'Morbid meditation must scale with nearby sarcophagi count'
    );

    // Test Natural Shrine focus
    const naturalShrine = meditateForPsyfocus(state, {
      colonistId: colAurelia,
      focusType: 'natural',
      hours: 2,
      naturalShrineNearby: true,
    });
    const naturalBare = meditateForPsyfocus(state, {
      colonistId: colAurelia,
      focusType: 'natural',
      hours: 2,
      naturalShrineNearby: false,
    });
    collectedSummaries.push(naturalShrine.result.summary);
    check(
      naturalShrine.result.ok &&
        naturalShrine.result.effectiveRatePerHour > naturalBare.result.effectiveRatePerHour,
      'Natural meditation must gain bonus near a Natural Shrine'
    );

    // Verify all 5 focus types produce strictly positive Psyfocus and cap cleanly at 100
    const allFiveOk = MEDITATION_FOCUS_TYPES.every((ft: MeditationFocusType) => {
      const m = meditateForPsyfocus(state, {
        colonistId: colAurelia,
        focusType: ft,
        hours: 1,
      });
      return m.result.ok && m.result.psyfocusGained > 0;
    });
    check(allFiveOk, 'All 5 meditation focus types must generate deterministic Psyfocus');

    // Fill Aurelia to 100% Psyfocus via Throne Meditation (12h -> capped at 100)
    const fullMed = meditateForPsyfocus(state, {
      colonistId: colAurelia,
      focusType: 'throne',
      hours: 10,
    });
    check(
      fullMed.result.ok && fullMed.result.psyfocusAfter === 100,
      `Psyfocus must clamp cleanly at 100 (got ${fullMed.result.psyfocusAfter})`
    );
    state = fullMed.state;

    // ========================================================================
    // 5. All 8 Tactical Psycasts, Level Gates, Cost Enforcement, Zero Enemy Nerfs & Psychic Coma
    // ========================================================================
    // Promote Voss to Yeoman (Psylink Lv 1) to test strict level gating!
    state = awardImperialHonor(state, {
      colonistId: colVoss,
      source: 'tribute_gold',
      amount: 150, // 6 Honor
    }).state;
    state = conductBestowingCeremony(state, { colonistId: colVoss }).state;
    state = meditateForPsyfocus(state, {
      colonistId: colVoss,
      focusType: 'anima_tree',
      hours: 6,
      animaShrinesCount: 2,
    }).state;

    // Lv 1 Voss MUST be blocked from Lv 2..6 psycasts
    const lockedSpells: PsycastId[] = [
      'waterskip',
      'beckon',
      'smokepop',
      'skip_teleport',
      'invisibility',
      'berserk_pulse',
    ];
    for (const lockedId of lockedSpells) {
      const attempt = castTacticalPsycast(state, {
        colonistId: colVoss,
        psycastId: lockedId,
      });
      check(
        !attempt.result.ok && attempt.result.psyfocusSpent === 0 && attempt.result.neuralHeatAdded === 0,
        `Psylink Lv 1 Yeoman must be blocked from casting Lv ${PSYCAST_CATALOG[lockedId].minPsylinkLevel} ${lockedId}`
      );
    }

    // Cast ALL 8 Authentic Tactical Psycasts with Count Aurelia (cooling heat between casts so each succeeds cleanly!)
    let castState = state;

    // 1. Burden (Lv 1: -50% hostile move speed)
    const castBurden = castTacticalPsycast(castState, {
      colonistId: colAurelia,
      psycastId: 'burden',
      targetLabel: 'Pirate Brawler',
      targetKind: 'hostile',
    });
    collectedSummaries.push(castBurden.result.summary);
    check(
      castBurden.result.ok &&
        castBurden.result.effect!.hostileMoveSpeedMultiplier === 0.5 &&
        castBurden.result.effect!.durationSeconds === 20 &&
        castBurden.result.effect!.enemyBaseStatMultiplier === 1 &&
        !castBurden.result.psychicComaTriggered,
      'Burden must halve hostile move speed (-50%) for 20s with zero enemy base stat nerf'
    );
    castState = castBurden.state;

    // 2. Stun (Lv 1: brief target stun)
    const castStun = castTacticalPsycast(castState, {
      colonistId: colAurelia,
      psycastId: 'stun',
      targetLabel: 'Centipede Blaster',
      targetKind: 'hostile',
    });
    collectedSummaries.push(castStun.result.summary);
    check(
      castStun.result.ok &&
        castStun.result.effect!.targetStunnedSeconds === 4 &&
        castStun.result.effect!.enemyBaseStatMultiplier === 1,
      'Stun must apply brief 4s target stun with zero enemy base stat nerf'
    );
    castState = castStun.state;

    // 3. Waterskip (Lv 2: extinguishes fires in radius)
    const castWater = castTacticalPsycast(castState, {
      colonistId: colAurelia,
      psycastId: 'waterskip',
      targetLabel: 'Burning Granary',
      targetKind: 'area',
      targetCount: 5,
    });
    collectedSummaries.push(castWater.result.summary);
    check(
      castWater.result.ok &&
        castWater.result.effect!.firesExtinguished === 5 &&
        castWater.result.effect!.radiusTiles === 2.5,
      'Waterskip must extinguish fires across 2.5-tile radius'
    );
    castState = castWater.state;

    // 4. Beckon (Lv 2: forces ranged sniper out of cover)
    const castBeckon = castTacticalPsycast(castState, {
      colonistId: colAurelia,
      psycastId: 'beckon',
      targetLabel: 'Raider Sniper',
      targetKind: 'hostile',
    });
    collectedSummaries.push(castBeckon.result.summary);
    check(
      castBeckon.result.ok &&
        castBeckon.result.effect!.forcedOutOfCover === true &&
        castBeckon.result.effect!.durationSeconds === 8 &&
        castBeckon.result.effect!.enemyBaseStatMultiplier === 1,
      'Beckon must force ranged sniper out of cover for 8s without nerfing stats'
    );
    castState = castBeckon.state;

    // 5. Smokepop (Lv 3: blocks enemy turret lock-on & concealment)
    const castSmoke = castTacticalPsycast(castState, {
      colonistId: colAurelia,
      psycastId: 'smokepop',
      targetLabel: 'Mech Turret Lane',
      targetKind: 'area',
    });
    collectedSummaries.push(castSmoke.result.summary);
    check(
      castSmoke.result.ok &&
        castSmoke.result.effect!.blocksTurretLockOn === true &&
        castSmoke.result.effect!.concealmentBonusPct === 35 &&
        castSmoke.result.effect!.radiusTiles === 3.5,
      'Smokepop must block turret lock-on and grant +35% concealment in 3.5-tile radius'
    );
    castState = castSmoke.state;

    // Cool combat heat smoothly before upper-tier casts
    const cooledCombat = dissipateNeuralHeat(castState, colAurelia, 45);
    check(
      cooledCombat.heatCooled > 0 && cooledCombat.neuralHeatAfter < castSmoke.result.neuralHeatAfter,
      'Combat Neural Heat dissipation must cool heat cleanly over elapsed seconds'
    );
    castState = cooledCombat.state;

    // 6. Skip Teleport (Lv 4: blink ally OR hostile + range validation)
    const skipTooFar = castTacticalPsycast(castState, {
      colonistId: colAurelia,
      psycastId: 'skip_teleport',
      targetKind: 'ally',
      fromPos: { x: 0, y: 0 },
      toPos: { x: 40, y: 0 },
    });
    check(!skipTooFar.result.ok, 'Skip Teleport beyond 28-tile range must be rejected');

    const skipAlly = castTacticalPsycast(castState, {
      colonistId: colAurelia,
      psycastId: 'skip_teleport',
      targetLabel: 'Wounded Medic',
      targetKind: 'ally',
      fromPos: { x: 10, y: 10 },
      toPos: { x: 22, y: 15 },
    });
    collectedSummaries.push(skipAlly.result.summary);
    check(
      skipAlly.result.ok &&
        skipAlly.result.effect!.teleportedTarget === true &&
        skipAlly.result.effect!.blinkDistanceTiles === 13,
      'Skip Teleport must blink ally cleanly across exact 13-tile displacement'
    );
    castState = skipAlly.state;

    const skipHostile = castTacticalPsycast(castState, {
      colonistId: colAurelia,
      psycastId: 'skip_teleport',
      targetLabel: 'Rocket Raider',
      targetKind: 'hostile',
      fromPos: { x: 30, y: 20 },
      toPos: { x: 18, y: 20 },
    });
    check(
      skipHostile.result.ok &&
        skipHostile.result.effect!.teleportedTarget === true &&
        skipHostile.result.effect!.blinkDistanceTiles === 12,
      'Skip Teleport must also allow blinking a hostile target tactically'
    );
    castState = skipHostile.state;

    // 7. Invisibility (Lv 5: untargetable stealth for rescue/flank; rejects hostile)
    const invisHostileBad = castTacticalPsycast(castState, {
      colonistId: colAurelia,
      psycastId: 'invisibility',
      targetKind: 'hostile',
    });
    check(!invisHostileBad.result.ok, 'Invisibility must reject targeting a hostile unit');

    const castInvis = castTacticalPsycast(castState, {
      colonistId: colAurelia,
      psycastId: 'invisibility',
      targetLabel: 'Rescue Medic',
      targetKind: 'ally',
    });
    collectedSummaries.push(castInvis.result.summary);
    check(
      castInvis.result.ok &&
        castInvis.result.effect!.untargetableStealth === true &&
        castInvis.result.effect!.durationSeconds === 15,
      'Invisibility must grant temporary 15s untargetable stealth'
    );
    castState = castInvis.state;

    // Cool down before Berserk Pulse
    castState = dissipateNeuralHeat(castState, colAurelia, 100).state;

    // 8. Berserk Pulse (Lv 6: turns clustered raiders hostile to each other!)
    const castBerserk = castTacticalPsycast(castState, {
      colonistId: colAurelia,
      psycastId: 'berserk_pulse',
      targetLabel: 'Pirate Breach Squad',
      targetKind: 'hostile',
      targetCount: 5,
    });
    collectedSummaries.push(castBerserk.result.summary);
    check(
      castBerserk.result.ok &&
        castBerserk.result.effect!.raidersTurnedBerserk === 5 &&
        castBerserk.result.effect!.radiusTiles === 2.9 &&
        castBerserk.result.effect!.durationSeconds === 15 &&
        castBerserk.result.effect!.enemyBaseStatMultiplier === 1 &&
        !castBerserk.result.psychicComaTriggered,
      'Berserk Pulse must turn 5 clustered raiders hostile to each other at full unnerfed strength'
    );
    castState = castBerserk.state;

    // Verify Neural Heat safety limiter prevents overload cleanly
    const limiterState = castTacticalPsycast(castState, {
      colonistId: colAurelia,
      psycastId: 'berserk_pulse',
      targetKind: 'hostile',
    }).state; // now at 130 / 140 heat!
    const safeBlocked = castTacticalPsycast(limiterState, {
      colonistId: colAurelia,
      psycastId: 'invisibility', // +35 -> 165 > 140
      targetKind: 'self',
      enforceHeatLimiter: true,
    });
    check(
      !safeBlocked.result.ok &&
        !safeBlocked.result.psychicComaTriggered &&
        safeBlocked.result.psyfocusSpent === 0,
      'enforceHeatLimiter must safely abort casts exceeding maxNeuralHeat without triggering Coma'
    );

    // Verify authentic Psychic Entropy Breakdown / Psychic Heatstroke & Coma when spamming past maxNeuralHeat!
    const overloadCast = castTacticalPsycast(limiterState, {
      colonistId: colAurelia,
      psycastId: 'berserk_pulse', // 130 + 65 = 195 > 140 -> severe Entropy Breakdown!
      targetLabel: 'Second Raider Wave',
      targetKind: 'hostile',
      targetCount: 4,
    });
    collectedSummaries.push(overloadCast.result.summary);
    check(
      overloadCast.result.ok &&
        overloadCast.result.entropyOverload &&
        overloadCast.result.psychicHeatstrokeTriggered &&
        overloadCast.result.psychicComaTriggered &&
        overloadCast.result.psychicComaDays >= PSYCHIC_COMA_MIN_DAYS &&
        overloadCast.result.psychicComaDays <= PSYCHIC_COMA_MAX_DAYS,
      'Casting beyond maxNeuralHeat must trigger Psychic Heatstroke and 2..4-day Psychic Coma'
    );

    const comatoseState = overloadCast.state;
    const comaEval = evaluateNobleCourtExpectations(
      comatoseState.colonists.find((c) => c.id === colAurelia)!
    );
    check(
      comaEval.statusLabel === 'Psychic Coma' &&
        comaEval.psychicComaMoodDelta === PSYCHIC_COMA_MOOD_PENALTY,
      'Comatose psycaster must show Psychic Coma status and -12 mood penalty'
    );

    // Cannot spam spells, meditate, or call permits while in Psychic Coma!
    const spamWhileComa = castTacticalPsycast(comatoseState, {
      colonistId: colAurelia,
      psycastId: 'burden',
      targetKind: 'hostile',
    });
    const medWhileComa = meditateForPsyfocus(comatoseState, {
      colonistId: colAurelia,
      focusType: 'throne',
      hours: 2,
    });
    const permitWhileComa = callImperialPermit(comatoseState, {
      colonistId: colAurelia,
      permitId: 'imperial_food_drop',
    });
    check(
      !spamWhileComa.result.ok && !medWhileComa.result.ok && !permitWhileComa.result.ok,
      'Psychic Coma must strictly block psycasting, meditation, and Imperial permits until recovered'
    );

    // Verify daily step dissipates Neural Heat passively and recovers Psychic Coma after recovery days
    const comaDaysToRecover = overloadCast.result.psychicComaDays;
    const day1AfterComa = stepRoyaltyPsycastsDaily(comatoseState, 1);
    check(
      day1AfterComa.result.totalHeatDissipated >= PSYCAST_DAILY_HEAT_DISSIPATION &&
        day1AfterComa.state.colonists.find((c) => c.id === colAurelia)!.psychicComaDays ===
          comaDaysToRecover - 1,
      'Daily step must dissipate passive Neural Heat and decrement Psychic Coma recovery days'
    );
    const fullRecovery = stepRoyaltyPsycastsDaily(comatoseState, comaDaysToRecover);
    check(
      fullRecovery.result.comasRecovered.includes('Aurelia') &&
        fullRecovery.state.colonists.find((c) => c.id === colAurelia)!.psychicComaDays === 0,
      'Psycaster must wake cleanly from Psychic Coma once recovery days elapse'
    );

    // Verify Psyfocus depletion blocks casting (zero freebies)
    let depletedState = registerRoyaltyColonist(state, {
      id: colMira,
      name: 'Mira',
      title: 'yeoman',
      psylinkLevel: 1,
      psyfocus: 1, // Burden needs 2%
    }).state;
    const noFocusCast = castTacticalPsycast(depletedState, {
      colonistId: colMira,
      psycastId: 'burden',
      targetKind: 'hostile',
    });
    check(
      !noFocusCast.result.ok && noFocusCast.result.psyfocusSpent === 0,
      'Psycasting with insufficient Psyfocus must be rejected (zero freebies)'
    );

    // ========================================================================
    // 6. All 3 Imperial Permits: Rank Gates, Cooldowns, Paid Honor Reuse & Zero Arbitrage
    // ========================================================================
    // Yeoman Voss cannot invoke ANY Imperial Permit
    for (const pid of IMPERIAL_PERMIT_IDS) {
      const blocked = callImperialPermit(state, { colonistId: colVoss, permitId: pid });
      check(
        !blocked.result.ok && blocked.result.cooldownDaysSet === 0,
        `Yeoman rank must be blocked from invoking ${pid}`
      );
    }

    // Knight rank unlocks imperial_food_drop ONLY (not Janissary or Orbital Salvo)
    let permitState = registerRoyaltyColonist(state, {
      id: 'col_knight_tester_000000000001',
      name: 'Garrett',
      title: 'knight',
      honor: 3, // below 4 emergency cost
    }).state;
    const knightFood = callImperialPermit(permitState, {
      colonistId: 'col_knight_tester_000000000001',
      permitId: 'imperial_food_drop',
      targetLabel: 'North Courtyard',
    });
    const knightJanissaryBlocked = callImperialPermit(permitState, {
      colonistId: 'col_knight_tester_000000000001',
      permitId: 'call_janissary_squad',
    });
    const knightSalvoBlocked = callImperialPermit(permitState, {
      colonistId: 'col_knight_tester_000000000001',
      permitId: 'orbital_salvo',
    });
    check(
      knightFood.result.ok &&
        knightFood.result.mealsDropped === IMPERIAL_FOOD_DROP_MEALS &&
        knightFood.result.cooldownDaysSet === IMPERIAL_PERMIT_COOLDOWN_DAYS &&
        knightFood.result.honorSpent === 0 &&
        !knightJanissaryBlocked.result.ok &&
        !knightSalvoBlocked.result.ok,
      'Knight rank must unlock Imperial Food Drop (20 rations, 45d cooldown) while blocking Praetor/Baron permits'
    );
    permitState = knightFood.state;

    // Cooldown enforcement without emergency Honor authorization
    const cdBlocked = callImperialPermit(permitState, {
      colonistId: 'col_knight_tester_000000000001',
      permitId: 'imperial_food_drop',
    });
    check(
      !cdBlocked.result.ok && cdBlocked.result.mealsDropped === 0,
      'Permit on cooldown must be blocked unless paid Honor emergency reuse is authorized'
    );

    // Emergency reuse blocked when Honor < 4 (Garrett has 3 Honor)
    const lowHonorEmergency = callImperialPermit(permitState, {
      colonistId: 'col_knight_tester_000000000001',
      permitId: 'imperial_food_drop',
      payHonorForEmergencyReuse: true,
    });
    check(
      !lowHonorEmergency.result.ok && lowHonorEmergency.result.honorSpent === 0,
      'Emergency permit reuse must be rejected when colonist lacks required Honor (zero freebies)'
    );

    // Count Aurelia invokes all 3 permits + paid Honor emergency reuse!
    let countPermitState = state; // Aurelia has 9 Honor
    const foodCall = callImperialPermit(countPermitState, {
      colonistId: colAurelia,
      permitId: 'imperial_food_drop',
      targetLabel: 'Granary Pad',
    });
    collectedSummaries.push(foodCall.result.summary);
    countPermitState = foodCall.state;

    const janCall = callImperialPermit(countPermitState, {
      colonistId: colAurelia,
      permitId: 'call_janissary_squad',
      targetLabel: 'West Killbox',
    });
    collectedSummaries.push(janCall.result.summary);
    check(
      janCall.result.ok &&
        janCall.result.troopsDeployed === 4 &&
        janCall.result.deploymentDurationDays === 3 &&
        janCall.result.squadCombatPower === 260 &&
        janCall.result.cooldownDaysSet === 45,
      'Call Janissary Squad must deploy 4 armored Imperial troops for 3 days with 45d cooldown'
    );
    countPermitState = janCall.state;

    const salvoCall = callImperialPermit(countPermitState, {
      colonistId: colAurelia,
      permitId: 'orbital_salvo',
      targetLabel: 'Siege Mortar Camp',
    });
    collectedSummaries.push(salvoCall.result.summary);
    check(
      salvoCall.result.ok &&
        salvoCall.result.shellsFired === 6 &&
        salvoCall.result.blastRadiusTiles === 5.5 &&
        salvoCall.result.totalExplosiveDamage === 480 &&
        salvoCall.result.cooldownDaysSet === 45,
      'Orbital Salvo must fire 6 high-explosive shells across 5.5-tile radius with 45d cooldown'
    );
    countPermitState = salvoCall.state;

    // Emergency paid Honor reuse on Imperial Food Drop (costs 4 Honor -> 9 - 4 = 5 remaining)
    const emergencyFood = callImperialPermit(countPermitState, {
      colonistId: colAurelia,
      permitId: 'imperial_food_drop',
      payHonorForEmergencyReuse: true,
      targetLabel: 'Emergency Hospital',
    });
    collectedSummaries.push(emergencyFood.result.summary);
    check(
      emergencyFood.result.ok &&
        emergencyFood.result.usedEmergencyHonor &&
        emergencyFood.result.honorSpent === 4 &&
        emergencyFood.result.honorRemaining === 5 &&
        emergencyFood.result.mealsDropped === 20 &&
        emergencyFood.state.totalEmergencyPermitCalls === 1,
      'Emergency Honor permit reuse must deduct exact 4 Honor, deliver rations, and reset 45d cooldown'
    );
    countPermitState = emergencyFood.state;

    // Advancing 45 days refreshes cooldowns back to 0 for normal permit use
    const after45Days = stepRoyaltyPsycastsDaily(countPermitState, IMPERIAL_PERMIT_COOLDOWN_DAYS);
    check(
      after45Days.result.permitsRefreshed === 3 &&
        after45Days.state.colonists.find((c) => c.id === colAurelia)!.permitCooldowns
          .imperial_food_drop === 0,
      'Stepping 45 days must refresh all 3 Imperial Permit cooldowns cleanly to 0'
    );

    // Zero-arbitrage economic audit on all 3 Imperial Permits!
    for (const pid of IMPERIAL_PERMIT_IDS) {
      const econ = evaluateImperialPermitEconomics(pid);
      collectedSummaries.push(econ.summary);
      check(
        econ.arbitrageBlocked &&
          econ.netArbitrageSilver < 0 &&
          econ.resaleSilverValue < econ.emergencyTributeSilverCost,
        `Permit ${pid} must enforce strict zero trade arbitrage (net=${econ.netArbitrageSilver} Silver)`
      );
    }
    const foodEcon = evaluateImperialPermitEconomics('imperial_food_drop');
    check(
      foodEcon.emergencyTributeSilverCost === 1000 &&
        foodEcon.resaleSilverValue === 160 &&
        foodEcon.netArbitrageSilver === -840,
      'Imperial Food Drop emergency reuse (4 Honor = 1000 Silver) must strictly exceed ration resale value (160 Silver)'
    );

    // ========================================================================
    // 7. 32-Char Colonist ID Lossless Compact Save (< 2.5 KB) & Determinism
    // ========================================================================
    // Build a realistic rich active state (nobles + coma + active effects + cooldowns + chronicle)
    let richState = castState;
    richState = callImperialPermit(richState, {
      colonistId: colAurelia,
      permitId: 'imperial_food_drop',
    }).state;
    richState = callImperialPermit(richState, {
      colonistId: colAurelia,
      permitId: 'call_janissary_squad',
    }).state;
    richState = registerRoyaltyColonist(richState, {
      id: colMira,
      name: 'Mira',
      title: 'praetor',
      honor: 12,
      psyfocus: 64.5,
      neuralHeat: 22.5,
      meditationFocus: 'morbid',
      ...buildFullySatisfiedCourt('praetor'),
    }).state;

    const savedJson = serializeRoyaltyPsycastsForSave(richState);
    heavyBytes = getRoyaltyPsycastsSaveBytes(richState);
    check(
      heavyBytes > 0 && heavyBytes < ROYALTY_PSYCASTS_SAVE_MAX_BYTES,
      `Rich Royalty save must stay strictly < 2560 B (< 2.5 KB), got ${heavyBytes} B`
    );

    // Deserialize from JSON string
    const restoredFromString = deserializeRoyaltyPsycastsFromSave(savedJson);
    // Deserialize from parsed compact object
    const parsedCompactObj = JSON.parse(savedJson) as unknown;
    const restoredFromObject = deserializeRoyaltyPsycastsFromSave(parsedCompactObj);

    check(
      serializeRoyaltyPsycastsForSave(restoredFromString) === savedJson,
      'Lossless save/reload from JSON string must round-trip byte-for-byte identically'
    );
    check(
      serializeRoyaltyPsycastsForSave(restoredFromObject) === savedJson,
      'deserializeRoyaltyPsycastsFromSave must accept parsed compact object losslessly'
    );

    // Verify 32-char, 28-char, and 21-char colonist IDs NEVER truncate!
    const restoredIds = restoredFromString.colonists.map((c) => c.id);
    check(
      restoredIds.includes(colAurelia) &&
        restoredIds.includes(colVoss) &&
        restoredIds.includes(colMira),
      'Full 32-char, 28-char, and 21-char uid-style colonist IDs must survive compact save/reload intact'
    );

    // Verify specific rich fields preserved identically
    const restoredAurelia = restoredFromString.colonists.find((c) => c.id === colAurelia)!;
    const origAurelia = richState.colonists.find((c) => c.id === colAurelia)!;
    check(
      restoredAurelia.title === origAurelia.title &&
        restoredAurelia.honor === origAurelia.honor &&
        restoredAurelia.psylinkLevel === origAurelia.psylinkLevel &&
        restoredAurelia.unlockedPsycasts.join(',') === origAurelia.unlockedPsycasts.join(',') &&
        restoredAurelia.psyfocus === origAurelia.psyfocus &&
        restoredAurelia.neuralHeat === origAurelia.neuralHeat &&
        restoredAurelia.wearingCrown === origAurelia.wearingCrown &&
        restoredAurelia.wearingPrestigeArmor === origAurelia.wearingPrestigeArmor &&
        restoredAurelia.permitCooldowns.imperial_food_drop === 45 &&
        restoredAurelia.permitCooldowns.call_janissary_squad === 45 &&
        restoredFromString.activeEffects.length === richState.activeEffects.length &&
        restoredFromString.claimedQuestIds.includes('imp-quest-01'),
      'All noble fields, unlocked psycast bitmask, apparel flags, permit cooldowns, active effects & claimed quests must restore losslessly'
    );

    // Graceful fallback on malformed inputs
    const fallbackBadStr = deserializeRoyaltyPsycastsFromSave('{bad-json');
    const fallbackNull = deserializeRoyaltyPsycastsFromSave(null);
    check(
      fallbackBadStr.day === 1 &&
        fallbackBadStr.colonists.length === 0 &&
        fallbackNull.day === 1 &&
        fallbackNull.colonists.length === 0,
      'Malformed or null save inputs must safely fall back to clean default state'
    );

    // Max-capacity stress test: 8 full Count nobles ALL with 32-char IDs, 6 active effects, 12 claimed quests, 6 chronicle lines!
    let stressState = createRimworldRoyaltyPsycastsState({ seed: 9999, day: 42 });
    const stressIds: string[] = [];
    for (let i = 0; i < MAX_ROYALTY_COLONISTS; i += 1) {
      const cid = `col_stress_1767063541234_id_000${i}`; // exactly 32 chars!
      stressIds.push(cid);
      stressState = registerRoyaltyColonist(stressState, {
        id: cid,
        name: `Noble Peer ${i + 1}`,
        title: IMPERIAL_TITLE_IDS[i % IMPERIAL_TITLE_IDS.length],
        honor: 40 + i,
        psylinkLevel: 6,
        psyfocus: 98.75,
        neuralHeat: 44.25,
        psychicSensitivity: 1.4,
        meditationFocus: MEDITATION_FOCUS_TYPES[i % MEDITATION_FOCUS_TYPES.length],
        courtRooms: {
          hasThrone: true,
          throneRoomImpressiveness: 94,
          throneRoomAreaTiles: 80,
          hasRoyalBed: true,
          bedroomImpressiveness: 91,
          bedroomAreaTiles: 40,
        },
        wearingCrown: true,
        wearingPrestigeArmor: true,
      }).state;
    }
    // Fill 12 claimed quests + 6 active psycast effects + 6 chronicle entries
    for (let q = 1; q <= 12; q += 1) {
      stressState = awardImperialHonor(stressState, {
        colonistId: stressIds[q % stressIds.length],
        source: 'imperial_quest',
        questId: `imp_quest_max_${q}`,
        questTitle: `Imperial Decree Mission Number ${q}`,
        questDifficulty: 'royal_decree',
        questCompleted: true,
      }).state;
    }
    for (let e = 0; e < 6; e += 1) {
      stressState = castTacticalPsycast(stressState, {
        colonistId: stressIds[e],
        psycastId: PSYCAST_IDS[e],
        targetLabel: `Hostile Raider Squad ${e + 1}`,
      }).state;
    }

    maxCapBytes = getRoyaltyPsycastsSaveBytes(stressState);
    const stressRestored = deserializeRoyaltyPsycastsFromSave(
      serializeRoyaltyPsycastsForSave(stressState)
    );
    check(
      maxCapBytes < ROYALTY_PSYCASTS_SAVE_MAX_BYTES,
      `Max-capacity 8-noble 32-char-ID stress save must stay strictly < 2560 B (< 2.5 KB), got ${maxCapBytes} B`
    );
    check(
      stressIds.every((sid) => stressRestored.colonists.some((c) => c.id === sid)),
      'All 8 32-char colonist IDs must survive max-capacity budget enforcement with ZERO truncation'
    );

    // Twin deterministic run test
    const runTwin = (): RimworldRoyaltyPsycastsState => {
      let s = createRimworldRoyaltyPsycastsState({
        seed: 7771,
        day: 3,
        colonists: [{ id: colAurelia, name: 'Aurelia' }],
      });
      s = awardImperialHonor(s, {
        colonistId: colAurelia,
        source: 'tribute_silver',
        amount: 3000,
      }).state;
      s = conductBestowingCeremony(s, { colonistId: colAurelia }).state;
      s = conductBestowingCeremony(s, { colonistId: colAurelia }).state;
      s = meditateForPsyfocus(s, {
        colonistId: colAurelia,
        focusType: 'anima_tree',
        hours: 5,
        animaShrinesCount: 2,
      }).state;
      s = castTacticalPsycast(s, {
        colonistId: colAurelia,
        psycastId: 'stun',
        targetKind: 'hostile',
      }).state;
      s = castTacticalPsycast(s, {
        colonistId: colAurelia,
        psycastId: 'beckon',
        targetKind: 'hostile',
      }).state;
      s = castTacticalPsycast(s, {
        colonistId: colAurelia,
        psycastId: 'beckon',
        targetKind: 'hostile',
      }).state;
      s = castTacticalPsycast(s, {
        colonistId: colAurelia,
        psycastId: 'beckon',
        targetKind: 'hostile',
      }).state;
      s = castTacticalPsycast(s, {
        colonistId: colAurelia,
        psycastId: 'beckon',
        targetKind: 'hostile',
      }).state; // overload coma deterministic roll
      return s;
    };
    const twinA = runTwin();
    const twinB = runTwin();
    check(
      serializeRoyaltyPsycastsForSave(twinA) === serializeRoyaltyPsycastsForSave(twinB) &&
        JSON.stringify(getRoyaltyPsycastsDigest(twinA)) ===
          JSON.stringify(getRoyaltyPsycastsDigest(twinB)),
      'Twin seeded runs (including entropy breakdown coma rolls) must be 100% deterministic'
    );

    // ========================================================================
    // 8. Plain-English Telemetry Digest & Zero Raw snake_case Audit
    // ========================================================================
    const digest = getRoyaltyPsycastsDigest(comatoseState);
    check(
      digest.headline.includes('Imperial Court') &&
        digest.highestTitleLabel === 'Count' &&
        digest.maxPsylinkLevel === 6 &&
        digest.comatoseCount === 1 &&
        digest.alerts.some((a) => a.includes('Psychic Coma')) &&
        digest.nobleLines.some((l) => l.includes('Aurelia') && l.includes('Count')) &&
        digest.recentChronicle.length > 0,
      'Plain-English telemetry digest must accurately surface Imperial titles, Psylink level, Coma alerts & chronicle'
    );

    const richDigest = getRoyaltyPsycastsDigest(richState);
    const userFacingStrings: string[] = [
      digest.headline,
      digest.courtSummary,
      digest.psylinkSummary,
      digest.permitSummary,
      ...digest.alerts,
      ...digest.nobleLines,
      ...digest.effectLines,
      ...digest.recentChronicle,
      richDigest.headline,
      richDigest.courtSummary,
      richDigest.psylinkSummary,
      richDigest.permitSummary,
      ...richDigest.alerts,
      ...richDigest.nobleLines,
      ...richDigest.effectLines,
      ...richDigest.recentChronicle,
      ...IMPERIAL_TITLE_IDS.flatMap((id) => [
        IMPERIAL_TITLE_CATALOG[id].label,
        IMPERIAL_TITLE_CATALOG[id].minThroneTierLabel,
        IMPERIAL_TITLE_CATALOG[id].minBedroomTierLabel,
        IMPERIAL_TITLE_CATALOG[id].description,
      ]),
      ...NOBLE_APPAREL_IDS.flatMap((id) => [
        NOBLE_APPAREL_CATALOG[id].label,
        NOBLE_APPAREL_CATALOG[id].description,
      ]),
      ...MEDITATION_FOCUS_TYPES.flatMap((id) => [
        MEDITATION_FOCUS_CATALOG[id].label,
        MEDITATION_FOCUS_CATALOG[id].description,
      ]),
      ...PSYCAST_IDS.flatMap((id) => [
        PSYCAST_CATALOG[id].label,
        PSYCAST_CATALOG[id].description,
      ]),
      ...IMPERIAL_PERMIT_IDS.flatMap((id) => [
        IMPERIAL_PERMIT_CATALOG[id].label,
        IMPERIAL_PERMIT_CATALOG[id].description,
      ]),
      ...collectedSummaries,
      ...comaEval.unmetReasons,
      day1AfterComa.result.summary,
      fullRecovery.result.summary,
    ];

    const snakeLeaks = userFacingStrings.filter((s) => SNAKE_CASE_REGEX.test(s));
    check(
      snakeLeaks.length === 0,
      `0 raw snake_case leaks allowed in user-facing text & digest (leaked: ${snakeLeaks.slice(0, 3).join(' | ')})`
    );

    const sanitizedCheck = sanitizePlainEnglishLabel('berserk_pulse_prestige_armor', 'Fallback');
    check(
      sanitizedCheck === 'Berserk Pulse Prestige Armor' && !SNAKE_CASE_REGEX.test(sanitizedCheck),
      `sanitizePlainEnglishLabel must cleanly convert snake_case (got "${sanitizedCheck}")`
    );

    // ========================================================================
    // 9. Static Determinism & Purity Audit (0 Math.random(), 0 UI/Bridge imports)
    // ========================================================================
    const srcPath = path.resolve(process.cwd(), 'src/game/systems/rimworldRoyaltyPsycasts.ts');
    const srcText = fs.readFileSync(srcPath, 'utf8');
    const forbiddenRng = ['Math', 'random'].join('.');
    const forbiddenBridge = ['liveRuntime', 'Bridge'].join('');
    check(
      !srcText.includes(forbiddenRng),
      'Static audit: 0 Math.random() allowed in rimworldRoyaltyPsycasts.ts'
    );
    check(
      !srcText.includes(forbiddenBridge),
      'Static audit: 0 runtime-bridge imports in standalone core'
    );
    check(
      !srcText.includes("from 'react'") && !srcText.includes('from "react"'),
      'Static audit: 0 React/UI imports in standalone core'
    );
  } finally {
    Math.random = originalRandom;
  }

  const passed = failures.length === 0;
  const summary = passed
    ? `${assertions} assertions passed (6 Imperial titles yeoman..count + paid Honor tribute/quests & Bestowing Ceremonies, Throne/Bedroom/Apparel -4..-12 Royal Discontent vs +6..+14 Royal Majesty, 5 meditation focus types, all 8 tactical psycasts Lv 1..6 + Psyfocus/Neural Heat + Psychic Heatstroke/Coma + zero enemy nerfs, 3 Imperial Permits Knight/Praetor/Baron + 45d cooldown + paid Honor emergency reuse + zero arbitrage, 32-char ID lossless save ${heavyBytes}B / max-cap ${maxCapBytes}B < 2.5KB, 0 Math.random, 0 raw snake_case)`
    : `${failures.length}/${assertions} assertions failed: ${failures.slice(0, 6).join(' | ')}`;

  return { passed, assertions, summary };
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1] && process.argv[1].includes('wave64RoyaltyPsycastsCore'));

if (isDirectRun) {
  const res = runWave64RoyaltyPsycastsCoreTests();
  console.log(`${res.passed ? 'PASS' : 'FAIL'} [wave64RoyaltyPsycastsCore]: ${res.summary}`);
  if (!res.passed) {
    process.exit(1);
  }
}
