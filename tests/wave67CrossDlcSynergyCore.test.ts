import fs from 'node:fs';
import path from 'node:path';
import {
  APOCRITON_PSYCHIC_HATE_MOOD_PENALTY,
  APOCRITON_RESURRECTION_CHARGES,
  BIONIC_ORGAN_CATALOG,
  BIONIC_ORGAN_IDS,
  BIOTECH_COMBAT_GENE_CATALOG,
  BIOTECH_COMBAT_GENES,
  BOSS_CHIP_CATALOG,
  BOSS_CHIP_IDS,
  BOSS_EMP_DELIVERY_CATALOG,
  BOSS_EMP_DELIVERY_MODES,
  BOSS_ESCORT_UNIT_CATALOG,
  BOSS_ESCORT_UNIT_TYPES,
  BOSS_TACTICAL_PSYCAST_CATALOG,
  BOSS_TACTICAL_PSYCAST_IDS,
  COMBAT_AP_BONUS_MAX,
  COMBAT_AP_BONUS_MIN,
  COMBAT_BLUNT_ARMOR_BONUS_MAX,
  COMBAT_DAMAGE_MULT_MAX,
  COMBAT_DAMAGE_MULT_MIN,
  COMBAT_HEAT_ARMOR_BONUS_MAX,
  COMBAT_INCOMING_DAMAGE_MIN,
  COMBAT_SHARP_ARMOR_BONUS_MAX,
  COMBAT_SQUAD_COMPOSURE_MAX,
  CROSS_DLC_MAX_ID_LENGTH,
  CROSS_DLC_SYNERGY_COMPACT_SAVE_MAX_BYTES,
  CROSS_DLC_SYNERGY_RICH_SAVE_MAX_BYTES,
  DIABOLUS_HELLFIRE_AOE_DAMAGE,
  DIABOLUS_HELLFIRE_DOUSED_SPLASH_DAMAGE,
  ENEMY_BASE_STAT_MULTIPLIER,
  FRIENDLY_COMBAT_MECH_CATALOG,
  GEAR_QUALITY_CATALOG,
  GEAR_QUALITY_TIERS,
  MECHANOID_BOSS_CATALOG,
  MECHANOID_BOSS_IDS,
  POWER_ARMOR_CATALOG,
  POWER_ARMOR_TIERS,
  ROYALTY_RANK_IDS,
  ROYALTY_RANK_SYNERGY_CATALOG,
  SACRED_RELIC_MAJESTY_MAX_PCT,
  SACRED_RELIC_MAJESTY_PER_RELIC_PCT,
  SCHISM_RESOLUTION_CATALOG,
  SCHISM_RESOLUTION_IDS,
  VOID_WARD_BIOFERRITE_COST,
  VOID_WARD_DURATION_DAYS,
  VOID_WARD_SILVER_COST,
  WARQUEEN_MAX_URCHIN_WAVES,
  WARQUEEN_URCHINS_PER_WAVE,
  ZERO_ARBITRAGE_MIN_SPREAD_RATIO,
  createCrossDlcSynergyState,
  deployBossTacticalPsycast,
  deserializeCrossDlcSynergyFromSave,
  engageMechanoidBossAssault,
  evaluateColonistCrossDlcCombatSynergy,
  evaluateCourtRoyaltyIdeologySynergy,
  evaluateVoidPsychicResonance,
  getCrossDlcSynergyDigest,
  getCrossDlcSynergySaveBytes,
  performPsychicWardConsecration,
  registerCourtSchismCrisis,
  resolveBossArmorMitigation,
  resolveCourtSchismCrisis,
  salvageBossWreckage,
  sanitizeId,
  sanitizePlainEnglishLabel,
  serializeCrossDlcSynergyForSave,
  stepCrossDlcSynergyDaily,
  strikeBossWithEmp,
  summonMechanoidBoss,
  verifyBossSalvageZeroArbitrage,
  type BossAssaultColonistInput,
  type CrossDlcSynergyState,
} from '../src/game/systems/rimworldCrossDlcSynergy';

const SNAKE_CASE_REGEX = /\b[a-z]+_[a-z0-9_]+\b/;

// Authentic full 32-character colonist IDs matching uid('col') format
const COL_ID_32_VANGUARD = 'col_vanguard_9f8e7d6c5b4a3210ab'; // 31 chars
const COL_ID_32_SCHEMER = 'col_schemer_1a2b3c4d5e6f7a8b9c0d'; // 32 chars
const COL_ID_32_CHAMPION = 'col_champ_0123456789abcdef012345'; // 32 chars
const COL_ID_32_GUIDE = 'col_guide_fedcba9876543210abcdef'; // 32 chars
const COL_ID_32_PSYCASTER = 'col_psyker_aabbccddeeff001122334'; // 32 chars
const COL_ID_32_MEDIC = 'col_medic_445566778899aabbccddee'; // 32 chars

export function runWave67CrossDlcSynergyCoreTests(): {
  passed: boolean;
  assertions: number;
  summary: string;
} {
  let assertions = 0;
  const failures: string[] = [];
  let richBytesObserved = 0;
  let compactBytesObserved = 0;
  let stressRichBytes = 0;
  let stressCompactBytes = 0;

  const check = (cond: boolean, message: string): void => {
    assertions += 1;
    if (!cond) {
      failures.push(message);
    }
  };

  // Poison Math.random across entire suite to enforce 100% deterministic PRNG
  const originalRandom = Math.random;
  Math.random = () => {
    throw new Error('Forbidden Math.random() invoked inside deterministic Cross-DLC Synergy core');
  };

  const collectedUserFacingStrings: string[] = [];

  try {
    // ========================================================================
    // 1. PILLAR 1: Quality x Power Armor x Bionics x Biotech Genes x Royalty
    // ========================================================================
    check(GEAR_QUALITY_TIERS.length === 7, 'Must expose all 7 RimWorld gear quality tiers');
    check(POWER_ARMOR_TIERS.length === 5, 'Must expose all 5 power armor tiers (cloth..cataphract)');
    check(
      COL_ID_32_SCHEMER.length === 32 &&
        COL_ID_32_CHAMPION.length === 32 &&
        COL_ID_32_GUIDE.length === 32 &&
        CROSS_DLC_MAX_ID_LENGTH === 32,
      'Test harness uses full 32-char uid(col) IDs'
    );

    const baseline = evaluateColonistCrossDlcCombatSynergy({
      colonistId: COL_ID_32_VANGUARD,
      colonistName: 'Mira Vance',
      combatRole: 'ranged',
      gearQuality: 'normal',
      powerArmorTier: 'cloth',
      royaltyRank: 'none',
    });
    collectedUserFacingStrings.push(baseline.summary, baseline.synergyTierLabel, ...baseline.activeFactorLabels);

    check(
      baseline.colonistId === COL_ID_32_VANGUARD,
      'Pillar 1 preserves full 32-char colonistId without truncation'
    );
    check(
      baseline.damageMult === 1.0 &&
        baseline.armorPenBonus === 0 &&
        baseline.squadComposureBonus === 0 &&
        baseline.enemyBaseStatMult === ENEMY_BASE_STAT_MULTIPLIER &&
        baseline.enemyBaseStatMult === 1.0,
      'Normal cloth commoner has exact 1.0 baseline damageMult, 0 AP bonus, 0 composure, and 1.0 enemyBaseStatMult'
    );

    // Monotonic 7-tier quality progression
    const qualityDamages = GEAR_QUALITY_TIERS.map(
      (q) =>
        evaluateColonistCrossDlcCombatSynergy({
          gearQuality: q,
          powerArmorTier: 'marine',
        }).damageMult
    );
    let qualityStrictlyIncreasing = true;
    for (let i = 1; i < qualityDamages.length; i += 1) {
      if (qualityDamages[i]! <= qualityDamages[i - 1]!) {
        qualityStrictlyIncreasing = false;
      }
    }
    check(
      qualityStrictlyIncreasing,
      `7-tier quality damageMult must strictly increase from awful to legendary (${qualityDamages.join(', ')})`
    );

    // Monotonic 5-tier power armor progression + Cataphract weight tradeoff vs Recon speed
    const armorSharpScores = POWER_ARMOR_TIERS.map(
      (tier) =>
        evaluateColonistCrossDlcCombatSynergy({
          gearQuality: 'normal',
          powerArmorTier: tier,
        }).sharpArmorBonus
    );
    let armorStrictlyIncreasing = true;
    for (let i = 1; i < armorSharpScores.length; i += 1) {
      if (armorSharpScores[i]! <= armorSharpScores[i - 1]!) {
        armorStrictlyIncreasing = false;
      }
    }
    check(
      armorStrictlyIncreasing,
      `5-tier power armor sharpArmorBonus must strictly increase cloth..cataphract (${armorSharpScores.join(', ')})`
    );

    const reconOnly = evaluateColonistCrossDlcCombatSynergy({
      powerArmorTier: 'recon',
      gearQuality: 'good',
    });
    const cataphractOnly = evaluateColonistCrossDlcCombatSynergy({
      powerArmorTier: 'cataphract',
      gearQuality: 'good',
    });
    const cataphractWithSpine = evaluateColonistCrossDlcCombatSynergy({
      powerArmorTier: 'cataphract',
      gearQuality: 'good',
      bionics: ['archotech_spine'],
    });
    check(
      reconOnly.moveSpeedMult === 1.0 &&
        cataphractOnly.moveSpeedMult < 1.0 &&
        cataphractWithSpine.moveSpeedMult > cataphractOnly.moveSpeedMult &&
        cataphractWithSpine.moveSpeedMult > 1.0,
      'Recon keeps full move speed, Cataphract incurs real weight slowdown, and Archotech Spine offsets Cataphract bulk'
    );

    // Explicit Biotech genes: robust, strong_melee, delicate, wimp
    const robustColonist = evaluateColonistCrossDlcCombatSynergy({
      powerArmorTier: 'flak',
      genes: ['robust'],
    });
    const delicateColonist = evaluateColonistCrossDlcCombatSynergy({
      powerArmorTier: 'flak',
      genes: ['delicate'],
    });
    const wimpColonist = evaluateColonistCrossDlcCombatSynergy({
      powerArmorTier: 'flak',
      royaltyRank: 'knight',
      genes: ['wimp'],
    });
    const strongMeleeColonist = evaluateColonistCrossDlcCombatSynergy({
      combatRole: 'melee',
      powerArmorTier: 'flak',
      genes: ['strong_melee'],
    });
    const plainMeleeColonist = evaluateColonistCrossDlcCombatSynergy({
      combatRole: 'melee',
      powerArmorTier: 'flak',
    });

    check(
      robustColonist.incomingDamageMult < baseline.incomingDamageMult &&
        robustColonist.bleedResistMult > baseline.bleedResistMult &&
        robustColonist.sharpArmorBonus > plainMeleeColonist.sharpArmorBonus,
      'Robust Biotech gene reduces incoming damage, boosts bleed resistance, and reinforces armor resilience'
    );
    check(
      delicateColonist.incomingDamageMult > baseline.incomingDamageMult &&
        delicateColonist.bleedResistMult < plainMeleeColonist.bleedResistMult,
      'Delicate Biotech gene increases incoming damage and worsens bleed vulnerability'
    );
    check(
      wimpColonist.painShockThresholdMult === 0.65 &&
        wimpColonist.damageMult < 1.0 &&
        wimpColonist.squadComposureBonus < ROYALTY_RANK_SYNERGY_CATALOG.knight.squadComposureBase,
      'Wimp gene drops pain shock threshold to 0.65, lowers damageMult, and reduces squad composure'
    );
    check(
      strongMeleeColonist.damageMult > plainMeleeColonist.damageMult &&
        strongMeleeColonist.armorPenBonus > plainMeleeColonist.armorPenBonus &&
        strongMeleeColonist.meleeAccuracyMult > plainMeleeColonist.meleeAccuracyMult,
      'Strong Melee gene boosts melee damageMult, armorPenBonus, and meleeAccuracyMult'
    );

    // Explicit Bionic organs: bionic_eye, bionic_arm, bionic_heart, archotech_spine
    const eyeColonist = evaluateColonistCrossDlcCombatSynergy({
      combatRole: 'ranged',
      bionics: ['bionic_eye'],
    });
    const armColonist = evaluateColonistCrossDlcCombatSynergy({
      combatRole: 'melee',
      bionics: ['bionic_arm'],
    });
    const heartColonist = evaluateColonistCrossDlcCombatSynergy({
      bionics: ['bionic_heart'],
    });
    check(
      eyeColonist.rangedAccuracyMult > baseline.rangedAccuracyMult &&
        eyeColonist.armorPenBonus > baseline.armorPenBonus,
      'Bionic Eye boosts rangedAccuracyMult and precision armorPenBonus'
    );
    check(
      armColonist.damageMult > baseline.damageMult &&
        armColonist.meleeAccuracyMult > baseline.meleeAccuracyMult,
      'Bionic Arm boosts damageMult and meleeAccuracyMult'
    );
    check(
      heartColonist.bleedResistMult > baseline.bleedResistMult &&
        heartColonist.moveSpeedMult > baseline.moveSpeedMult &&
        heartColonist.incomingDamageMult < baseline.incomingDamageMult,
      'Bionic Heart boosts bleedResistMult, moveSpeedMult, and trauma stabilization'
    );

    // Lower-bound clamp check (worst-case Awful + Cloth + Delicate + Wimp)
    const worstCase = evaluateColonistCrossDlcCombatSynergy({
      combatRole: 'melee',
      gearQuality: 'awful',
      powerArmorTier: 'cloth',
      genes: ['delicate', 'wimp'],
      royaltyRank: 'none',
    });
    check(
      worstCase.damageMult >= COMBAT_DAMAGE_MULT_MIN &&
        worstCase.damageMult === 0.72 &&
        worstCase.armorPenBonus >= COMBAT_AP_BONUS_MIN &&
        worstCase.armorPenBonus === -0.05 &&
        worstCase.squadComposureBonus === 0,
      `Worst-case colonist clamps strictly to damageMult=0.72 (got ${worstCase.damageMult}) and armorPenBonus=-0.05 (got ${worstCase.armorPenBonus})`
    );

    // Upper-bound clamp check & ZERO UNKILLABLE GODS
    const maxStacked = evaluateColonistCrossDlcCombatSynergy({
      colonistId: COL_ID_32_CHAMPION,
      colonistName: 'Countess Valeria',
      combatRole: 'melee',
      weaponQuality: 'legendary',
      armorQuality: 'legendary',
      powerArmorTier: 'cataphract',
      hasPrestigeArmor: true,
      hasImperialCrown: true,
      bionics: ['bionic_eye', 'bionic_arm', 'bionic_heart', 'archotech_spine'],
      genes: ['robust', 'strong_melee', 'very_fast_runner', 'heat_super_tolerance'],
      royaltyRank: 'count',
    });
    collectedUserFacingStrings.push(maxStacked.summary, maxStacked.synergyTierLabel);

    check(
      maxStacked.damageMult === COMBAT_DAMAGE_MULT_MAX &&
        maxStacked.armorPenBonus === COMBAT_AP_BONUS_MAX &&
        maxStacked.sharpArmorBonus <= COMBAT_SHARP_ARMOR_BONUS_MAX &&
        maxStacked.bluntArmorBonus <= COMBAT_BLUNT_ARMOR_BONUS_MAX &&
        maxStacked.heatArmorBonus <= COMBAT_HEAT_ARMOR_BONUS_MAX &&
        maxStacked.squadComposureBonus === COMBAT_SQUAD_COMPOSURE_MAX,
      `Max-stacked colonist strictly clamps to exact caps (dmg=${maxStacked.damageMult}, ap=${maxStacked.armorPenBonus}, sharp=${maxStacked.sharpArmorBonus}, comp=${maxStacked.squadComposureBonus})`
    );
    check(
      maxStacked.incomingDamageMult >= COMBAT_INCOMING_DAMAGE_MIN &&
        maxStacked.incomingDamageMult <= 0.78 &&
        maxStacked.enemyBaseStatMult === 1.0,
      `Zero unkillable gods invariant: max-stacked incomingDamageMult stays >= 0.68 and <= 0.78 (got ${maxStacked.incomingDamageMult})`
    );

    // ========================================================================
    // 2. PILLAR 2: Norland Court x Imperial Royalty x Deep Ideology Synergy
    // ========================================================================
    const commonerCourt = evaluateCourtRoyaltyIdeologySynergy({
      highestRoyaltyRank: 'none',
      enshrinedRelicCount: 0,
    });
    check(
      commonerCourt.stewardMandateReachBonus === 0 &&
        commonerCourt.throneDiplomacyLeverage === 0 &&
        commonerCourt.sacredRelicMajestyBonusPct === 0 &&
        !commonerCourt.crisisTriggered,
      'Commoner court has 0 Steward reach, 0 Throne diplomacy leverage, 0% relic majesty, and no crisis'
    );

    const yeomanCourt = evaluateCourtRoyaltyIdeologySynergy({
      highestRoyaltyRank: 'yeoman',
      enshrinedRelicCount: 1,
    });
    const knightCourt = evaluateCourtRoyaltyIdeologySynergy({
      highestRoyaltyRank: 'knight',
      enshrinedRelicCount: 2,
    });
    const countCourt = evaluateCourtRoyaltyIdeologySynergy({
      highestRoyaltyRank: 'count',
      enshrinedRelicCount: 5, // Must cap at +12%
    });
    collectedUserFacingStrings.push(yeomanCourt.summary, knightCourt.summary, countCourt.summary);

    check(
      yeomanCourt.stewardMandateReachBonus === 1 &&
        knightCourt.stewardMandateReachBonus === 2 &&
        countCourt.stewardMandateReachBonus === 3,
      'Imperial Steward Mandate reach scales +1 (Yeoman/Acolyte), +2 (Knight/Praetor), +3 (Baron/Count)'
    );
    check(
      yeomanCourt.throneDiplomacyLeverage === 4 &&
        knightCourt.throneDiplomacyLeverage >= 8 &&
        knightCourt.throneDiplomacyLeverage <= 14 &&
        countCourt.throneDiplomacyLeverage === 14,
      `Throne Diplomacy leverage scales cleanly within +4..+14 across Imperial titles (yeoman=${yeomanCourt.throneDiplomacyLeverage}, knight=${knightCourt.throneDiplomacyLeverage}, count=${countCourt.throneDiplomacyLeverage})`
    );
    check(
      yeomanCourt.sacredRelicMajestyBonusPct === SACRED_RELIC_MAJESTY_PER_RELIC_PCT &&
        knightCourt.sacredRelicMajestyBonusPct === 8 &&
        countCourt.sacredRelicMajestyBonusPct === SACRED_RELIC_MAJESTY_MAX_PCT &&
        countCourt.sacredRelicMajestyMult === 1.12,
      'Sacred Relic Throne Majesty gives +4% per enshrined relic capped strictly at +12%'
    );

    // Loyal non-schemer with low certainty does NOT spark a noble schemer schism
    const nonSchemerEval = evaluateCourtRoyaltyIdeologySynergy({
      highestRoyaltyRank: 'baron',
      nobles: [
        {
          colonistId: COL_ID_32_SCHEMER,
          colonistName: 'Lord Alaric',
          royaltyRank: 'baron',
          isSchemer: false,
          ideologyCertaintyPct: 30,
          royalDiscontentMoodDelta: -8,
        },
      ],
    });
    check(!nonSchemerEval.crisisTriggered, 'Non-schemer noble does not trigger Succession Intrigue / Heretic Schism');

    // Schemer with low Certainty (< 45) -> Heretic Schism
    const hereticSchismEval = evaluateCourtRoyaltyIdeologySynergy({
      nobles: [
        {
          colonistId: COL_ID_32_SCHEMER,
          colonistName: 'Baron Cassian',
          royaltyRank: 'baron',
          isSchemer: true,
          ideologyCertaintyPct: 34,
          royalDiscontentMoodDelta: 4,
        },
      ],
    });
    collectedUserFacingStrings.push(hereticSchismEval.summary, hereticSchismEval.crisisLabel, ...hereticSchismEval.triggerReasons);
    check(
      hereticSchismEval.crisisTriggered &&
        hereticSchismEval.crisisKind === 'heretic_schism' &&
        hereticSchismEval.instigatorId === COL_ID_32_SCHEMER,
      'Noble Schemer with Certainty < 45 triggers heretic_schism preserving full 32-char instigatorId'
    );

    // Schemer with Royal Discontent (< 0) -> Succession Intrigue
    const intrigueEval = evaluateCourtRoyaltyIdeologySynergy({
      nobles: [
        {
          colonistId: COL_ID_32_SCHEMER,
          colonistName: 'Baron Cassian',
          royaltyRank: 'baron',
          isSchemer: true,
          ideologyCertaintyPct: 78,
          royalDiscontentMoodDelta: -8,
        },
      ],
    });
    check(
      intrigueEval.crisisTriggered &&
        intrigueEval.crisisKind === 'succession_intrigue' &&
        intrigueEval.throneDiplomacyLeverage <= 12,
      'Noble Schemer with Royal Discontent (< 0) triggers succession_intrigue'
    );

    // Schemer with BOTH low Certainty AND Royal Discontent -> dual critical schism
    const dualSchismEval = evaluateCourtRoyaltyIdeologySynergy({
      nobles: [
        {
          colonistId: COL_ID_32_SCHEMER,
          colonistName: 'Baron Cassian',
          royaltyRank: 'baron',
          isSchemer: true,
          ideologyCertaintyPct: 28,
          royalDiscontentMoodDelta: -10,
        },
      ],
    });
    check(
      dualSchismEval.crisisTriggered &&
        dualSchismEval.crisisKind === 'succession_heresy_schism' &&
        dualSchismEval.schismSeverityScore >= 70,
      'Noble Schemer with both Certainty < 45 and Royal Discontent < 0 triggers critical succession_heresy_schism'
    );

    // Stateful crisis resolution tests (all 3 paid options + strict atomic rollback)
    let courtState = createCrossDlcSynergyState({
      seed: 6701,
      day: 10,
      resources: { silver: 50, honor: 0 }, // Intentionally too poor!
    });
    const opened1 = registerCourtSchismCrisis(courtState, {
      nobles: [
        {
          colonistId: COL_ID_32_SCHEMER,
          colonistName: 'Baron Cassian',
          royaltyRank: 'baron',
          isSchemer: true,
          ideologyCertaintyPct: 32,
          royalDiscontentMoodDelta: -6,
        },
      ],
    });
    courtState = opened1.state;
    check(
      opened1.crisisOpened &&
        courtState.activeSchism !== null &&
        courtState.activeSchism.instigatorId === COL_ID_32_SCHEMER,
      'registerCourtSchismCrisis opens active schism with exact 32-char instigatorId'
    );

    // Atomic rollback on shortfall (insufficient silver & honor)
    const snapBeforeBroke = serializeCrossDlcSynergyForSave(courtState);
    const brokeInq = resolveCourtSchismCrisis(courtState, { resolution: 'moral_inquisition' });
    const brokeEdict = resolveCourtSchismCrisis(courtState, { resolution: 'throne_edict' });
    const brokeDuel = resolveCourtSchismCrisis(courtState, { resolution: 'honor_duel' });
    collectedUserFacingStrings.push(brokeInq.result.summary, brokeEdict.result.summary, brokeDuel.result.summary);
    check(
      !brokeInq.result.ok &&
        brokeInq.result.rolledBack &&
        !brokeEdict.result.ok &&
        brokeEdict.result.rolledBack &&
        !brokeDuel.result.ok &&
        brokeDuel.result.rolledBack &&
        serializeCrossDlcSynergyForSave(brokeInq.state) === snapBeforeBroke &&
        serializeCrossDlcSynergyForSave(brokeEdict.state) === snapBeforeBroke &&
        serializeCrossDlcSynergyForSave(brokeDuel.state) === snapBeforeBroke,
      'All 3 schism resolutions strictly roll back atomically on silver/honor shortfall with zero partial deduction'
    );

    // Funded state: test prerequisite rollback (no Moral Guide) & paid Moral Inquisition
    const fundedCourt = createCrossDlcSynergyState({
      seed: 6701,
      day: 10,
      resources: { silver: 500, honor: 6 },
    });
    const fundedSchism = registerCourtSchismCrisis(fundedCourt, {
      nobles: [
        {
          colonistId: COL_ID_32_SCHEMER,
          colonistName: 'Baron Cassian',
          royaltyRank: 'baron',
          isSchemer: true,
          ideologyCertaintyPct: 32,
          royalDiscontentMoodDelta: 2,
        },
      ],
    }).state;

    const noGuideInq = resolveCourtSchismCrisis(fundedSchism, {
      resolution: 'moral_inquisition',
      hasMoralGuide: false,
    });
    check(
      !noGuideInq.result.ok &&
        noGuideInq.result.rolledBack &&
        noGuideInq.state.resources.silver === 500 &&
        noGuideInq.state.resources.honor === 6,
      'Moral Inquisition rolls back atomically if hasMoralGuide is false'
    );

    const paidInq = resolveCourtSchismCrisis(fundedSchism, {
      resolution: 'moral_inquisition',
      hasMoralGuide: true,
    });
    collectedUserFacingStrings.push(paidInq.result.summary);
    check(
      paidInq.result.ok &&
        paidInq.result.crisisCleared &&
        paidInq.state.activeSchism === null &&
        paidInq.state.resources.silver === 500 - SCHISM_RESOLUTION_CATALOG.moral_inquisition.silverCost &&
        paidInq.state.resources.honor === 6 - SCHISM_RESOLUTION_CATALOG.moral_inquisition.honorCost &&
        paidInq.result.certaintyAfterPct === 62,
      'Paid Moral Inquisition deducts 80 silver + 1 honor, raises certainty +30%, and clears schism'
    );

    // Test Throne Edict (prerequisite rollback + paid resolution + edict calm suppression)
    const noRankEdict = resolveCourtSchismCrisis(fundedSchism, {
      resolution: 'throne_edict',
      issuerRank: 'none',
    });
    check(
      !noRankEdict.result.ok && noRankEdict.result.rolledBack && noRankEdict.state.resources.silver === 500,
      'Imperial Throne Edict rolls back atomically for untitled Commoner issuer'
    );

    const paidEdict = resolveCourtSchismCrisis(fundedSchism, {
      resolution: 'throne_edict',
      issuerRank: 'baron',
    });
    collectedUserFacingStrings.push(paidEdict.result.summary);
    check(
      paidEdict.result.ok &&
        paidEdict.result.crisisCleared &&
        paidEdict.state.resources.silver === 500 - SCHISM_RESOLUTION_CATALOG.throne_edict.silverCost &&
        paidEdict.state.resources.honor === 6 - SCHISM_RESOLUTION_CATALOG.throne_edict.honorCost &&
        paidEdict.state.courtEdictCalmDaysRemaining === 4,
      'Paid Throne Edict deducts 120 silver + 2 honor, clears schism, and grants 4-day royal calm'
    );

    const suppressedEval = evaluateCourtRoyaltyIdeologySynergy({
      courtEdictCalmDaysRemaining: paidEdict.state.courtEdictCalmDaysRemaining,
      nobles: [
        {
          colonistId: COL_ID_32_SCHEMER,
          colonistName: 'Baron Cassian',
          royaltyRank: 'baron',
          isSchemer: true,
          ideologyCertaintyPct: 30,
          royalDiscontentMoodDelta: -8,
        },
      ],
    });
    check(
      !suppressedEval.crisisTriggered && suppressedEval.crisisSuppressedByEdict,
      'Active Imperial Throne Edict suppresses immediate schism re-trigger while calm days remain'
    );

    // Test Honor Duel (strong champion wins with wound + 32-char ID vs weak champion loss risk!)
    const strongDuel = resolveCourtSchismCrisis(fundedSchism, {
      resolution: 'honor_duel',
      championId: COL_ID_32_CHAMPION,
      championName: 'Sir Gareth',
      championCombatPower: 220,
      schemerCombatPower: 70,
    });
    collectedUserFacingStrings.push(strongDuel.result.summary);
    check(
      strongDuel.result.ok &&
        strongDuel.result.crisisCleared &&
        strongDuel.state.resources.silver === 500 - SCHISM_RESOLUTION_CATALOG.honor_duel.silverCost &&
        strongDuel.state.resources.honor === 6 - SCHISM_RESOLUTION_CATALOG.honor_duel.honorCost &&
        strongDuel.result.championDamageTaken > 0 &&
        strongDuel.state.recentCasualties.some((c) => c.colonistId === COL_ID_32_CHAMPION),
      'Paid Honor Duel deducts 60 silver + 1 honor, resolves schism on champion victory, records real wound & preserves 32-char championId'
    );

    // Weak champion vs elite schemer can genuinely lose & be downed
    let weakDuelObservedDefeat = false;
    for (let testSeed = 7001; testSeed <= 7015; testSeed += 1) {
      const s0 = registerCourtSchismCrisis(
        createCrossDlcSynergyState({ seed: testSeed, day: 12, resources: { silver: 200, honor: 4 } }),
        {
          nobles: [
            {
              colonistId: COL_ID_32_SCHEMER,
              colonistName: 'Duke Malakor',
              royaltyRank: 'count',
              isSchemer: true,
              ideologyCertaintyPct: 25,
              royalDiscontentMoodDelta: -10,
            },
          ],
        }
      ).state;
      const d = resolveCourtSchismCrisis(s0, {
        resolution: 'honor_duel',
        championId: COL_ID_32_CHAMPION,
        championName: 'Novice Page',
        championCombatPower: 35,
        schemerCombatPower: 185,
      });
      if (d.result.duelOutcome === 'champion_defeated' && d.result.championDowned && !d.result.crisisCleared) {
        weakDuelObservedDefeat = true;
        break;
      }
    }
    check(
      weakDuelObservedDefeat,
      'Underpowered champion genuinely risks defeat and downing in Honor Duel (zero guaranteed free wins)'
    );

    // ========================================================================
    // 3. PILLAR 3: 3 Escalating Unnerfed Mechanoid Boss Chains + EMP + Psycasts
    // ========================================================================
    check(MECHANOID_BOSS_IDS.length === 3, 'MECHANOID_BOSS_CATALOG must have exactly 3 escalating bosses');
    const diabSpec = MECHANOID_BOSS_CATALOG.diabolus_boss;
    const wqSpec = MECHANOID_BOSS_CATALOG.warqueen_boss;
    const apoSpec = MECHANOID_BOSS_CATALOG.apocriton_boss;

    check(
      diabSpec.hellfireAoEDamage === 58 &&
        DIABOLUS_HELLFIRE_AOE_DAMAGE === 58 &&
        diabSpec.armorSharp === 0.75 &&
        diabSpec.armorBlunt === 0.55 &&
        diabSpec.armorHeat === 0.90 &&
        diabSpec.summonCost.steel === 25 &&
        diabSpec.summonCost.component === 2 &&
        diabSpec.dropChip === 'signal_chip' &&
        diabSpec.escorts.length === 2 &&
        diabSpec.escorts[0]?.unitType === 'militor' &&
        diabSpec.escorts[0]?.count === 2 &&
        diabSpec.escorts[1]?.unitType === 'pikeman' &&
        diabSpec.escorts[1]?.count === 1,
      'Diabolus spec matches exact 58 heat AoE, 75/55/90% armor, 2 Militors + 1 Pikeman, 25 steel + 2 component, drops signal_chip'
    );
    check(
      wqSpec.warUrchinMaxWaves === 3 &&
        wqSpec.warUrchinsPerWave === 3 &&
        WARQUEEN_MAX_URCHIN_WAVES === 3 &&
        WARQUEEN_URCHINS_PER_WAVE === 3 &&
        wqSpec.armorSharp === 0.82 &&
        wqSpec.armorBlunt === 0.60 &&
        wqSpec.armorHeat === 0.75 &&
        wqSpec.requiredChip === 'signal_chip' &&
        wqSpec.summonCost.steel === 40 &&
        wqSpec.summonCost.component === 3 &&
        wqSpec.dropChip === 'powerfocus_chip' &&
        wqSpec.escorts[0]?.unitType === 'lancer' &&
        wqSpec.escorts[0]?.count === 2 &&
        wqSpec.escorts[1]?.unitType === 'scyther' &&
        wqSpec.escorts[1]?.count === 1,
      'Warqueen spec matches exact 3 War Urchin waves, 82/60/75% armor, 2 Lancers + 1 Scyther, signal_chip req, 40 steel + 3 comp, drops powerfocus_chip'
    );
    check(
      apoSpec.resurrectionCharges === 1 &&
        APOCRITON_RESURRECTION_CHARGES === 1 &&
        apoSpec.psychicHateMoodPenalty === -14 &&
        APOCRITON_PSYCHIC_HATE_MOOD_PENALTY === -14 &&
        apoSpec.armorSharp === 0.88 &&
        apoSpec.armorBlunt === 0.70 &&
        apoSpec.armorHeat === 0.80 &&
        apoSpec.requiredChip === 'powerfocus_chip' &&
        apoSpec.summonCost.steel === 60 &&
        apoSpec.summonCost.component === 4 &&
        apoSpec.summonCost.silver === 150 &&
        apoSpec.dropChip === 'nano_structuring_chip' &&
        apoSpec.escorts[0]?.unitType === 'centipede_blaster' &&
        apoSpec.escorts[0]?.count === 2 &&
        apoSpec.escorts[1]?.unitType === 'scyther' &&
        apoSpec.escorts[1]?.count === 2,
      'Apocriton spec matches exact 1-time resurrection, -14 Psychic Hate, 88/70/80% armor, 2 Centipede Blasters + 2 Scythers, powerfocus_chip req, 60 steel + 4 comp + 150 silver, drops nano_structuring_chip'
    );

    // Prepare campaign state for full 3-tier Boss Progression Chain
    let bossState = createCrossDlcSynergyState({
      seed: 6767,
      day: 14,
      resources: {
        silver: 1200,
        honor: 8,
        steel: 300,
        component: 30,
        plasteel: 40,
        empShells: 12,
        bioferrite: 60,
      },
    });

    // Gate checks & atomic rollbacks BEFORE Tier 1 defeat
    const noRelayDiab = summonMechanoidBoss(bossState, {
      bossId: 'diabolus_boss',
      hasCommsConsole: false,
      hasXenoLab: false,
    });
    check(
      !noRelayDiab.result.ok &&
        noRelayDiab.result.rolledBack &&
        noRelayDiab.state.resources.steel === 300 &&
        noRelayDiab.state.resources.component === 30,
      'Diabolus summon rolls back atomically when neither Comms Console nor Xeno Lab is present'
    );

    const lockedWarqueen = summonMechanoidBoss(bossState, {
      bossId: 'warqueen_boss',
      hasCommsConsole: true,
    });
    const lockedApocriton = summonMechanoidBoss(bossState, {
      bossId: 'apocriton_boss',
      hasXenoLab: true,
    });
    collectedUserFacingStrings.push(noRelayDiab.result.summary, lockedWarqueen.result.summary, lockedApocriton.result.summary);
    check(
      !lockedWarqueen.result.ok &&
        lockedWarqueen.result.rolledBack &&
        !lockedApocriton.result.ok &&
        lockedApocriton.result.rolledBack,
      'Tier 2 Warqueen and Tier 3 Apocriton are strictly locked until required progression chips are earned'
    );

    const brokeSummon = summonMechanoidBoss(
      createCrossDlcSynergyState({ seed: 1, day: 14, resources: { steel: 10, component: 1 } }),
      { bossId: 'diabolus_boss', hasCommsConsole: true }
    );
    check(
      !brokeSummon.result.ok &&
        brokeSummon.result.rolledBack &&
        brokeSummon.state.resources.steel === 10 &&
        brokeSummon.state.resources.component === 1,
      'Boss summon rolls back atomically on steel/component shortfall'
    );

    // ── TIER 1: Summon Diabolus, Test Hellfire vs Waterskip, EMP Adaptation, Defeat & Salvage
    const sumDiab = summonMechanoidBoss(bossState, {
      bossId: 'diabolus_boss',
      hasCommsConsole: true,
      mechanitorName: 'Mechanitor Kael',
    });
    bossState = sumDiab.state;
    collectedUserFacingStrings.push(sumDiab.result.summary);
    check(
      sumDiab.result.ok &&
        bossState.activeBoss !== null &&
        bossState.activeBoss.bossId === 'diabolus_boss' &&
        bossState.activeBoss.escorts.length === 3 &&
        bossState.resources.steel === 275 &&
        bossState.resources.component === 28,
      'Summoning Diabolus deducts exact 25 steel + 2 component and spawns 3 escorts (2 Militors + 1 Pikeman)'
    );

    // Duplicate summon while boss active rejected atomically
    const dupSummon = summonMechanoidBoss(bossState, {
      bossId: 'diabolus_boss',
      hasCommsConsole: true,
    });
    check(!dupSummon.result.ok && dupSummon.result.rolledBack, 'Cannot summon a second boss while one is active');

    // Elite cross-DLC squad (preserving 32-char colonist IDs!)
    const eliteSquad: BossAssaultColonistInput[] = [
      {
        colonistId: COL_ID_32_VANGUARD,
        colonistName: 'Mira Vance',
        combatRole: 'ranged',
        weaponQuality: 'masterwork',
        armorQuality: 'excellent',
        powerArmorTier: 'marine',
        bionics: ['bionic_eye', 'bionic_heart'],
        genes: ['robust', 'great_shooting'],
        royaltyRank: 'knight',
        baseWeaponDamage: 34,
        baseArmorPenetration: 0.42,
      },
      {
        colonistId: COL_ID_32_CHAMPION,
        colonistName: 'Sir Gareth',
        combatRole: 'melee',
        weaponQuality: 'legendary',
        armorQuality: 'masterwork',
        powerArmorTier: 'cataphract',
        hasPrestigeArmor: true,
        bionics: ['bionic_arm', 'bionic_heart', 'archotech_spine'],
        genes: ['robust', 'strong_melee'],
        royaltyRank: 'baron',
        baseWeaponDamage: 38,
        baseArmorPenetration: 0.46,
      },
      {
        colonistId: COL_ID_32_PSYCASTER,
        colonistName: 'Adept Lyra',
        combatRole: 'ranged',
        weaponQuality: 'excellent',
        armorQuality: 'good',
        powerArmorTier: 'recon',
        bionics: ['bionic_eye'],
        genes: ['psychic_hypersensitive', 'heat_super_tolerance'],
        royaltyRank: 'praetor',
        baseWeaponDamage: 32,
        baseArmorPenetration: 0.40,
      },
      {
        colonistId: COL_ID_32_MEDIC,
        colonistName: 'Dr. Orin',
        combatRole: 'ranged',
        weaponQuality: 'good',
        armorQuality: 'good',
        powerArmorTier: 'marine',
        bionics: ['bionic_heart'],
        genes: ['robust'],
        royaltyRank: 'yeoman',
        baseWeaponDamage: 30,
        baseArmorPenetration: 0.38,
      },
    ];

    // Compare undoused Hellfire Cannon vs Waterskip-doused Hellfire Cannon from identical state!
    const undousedRound = engageMechanoidBossAssault(bossState, {
      colonists: eliteSquad.slice(0, 2),
      rounds: 1,
    });
    check(
      undousedRound.result.ok &&
        undousedRound.result.hellfireFired &&
        !undousedRound.result.hellfireWasDoused &&
        undousedRound.result.hellfireRawAoEDamage === DIABOLUS_HELLFIRE_AOE_DAMAGE,
      'Undoused Diabolus fires full unnerfed 58 heat AoE Hellfire Cannon'
    );

    // Test Psycast guardrails (too low Psylink, too low Psyfocus, Neural Heat cap rollback)
    const lowLinkPsy = deployBossTacticalPsycast(bossState, {
      psycastId: 'waterskip',
      casterId: COL_ID_32_PSYCASTER,
      casterName: 'Adept Lyra',
      psylinkLevel: 1, // Waterskip requires Lv 2
      casterPsyfocus: 80,
      casterNeuralHeat: 0,
      casterMaxNeuralHeat: 60,
    });
    const lowFocusPsy = deployBossTacticalPsycast(bossState, {
      psycastId: 'waterskip',
      casterId: COL_ID_32_PSYCASTER,
      casterName: 'Adept Lyra',
      psylinkLevel: 4,
      casterPsyfocus: 10, // Needs 18
      casterNeuralHeat: 0,
      casterMaxNeuralHeat: 60,
    });
    const overHeatPsy = deployBossTacticalPsycast(bossState, {
      psycastId: 'waterskip',
      casterId: COL_ID_32_PSYCASTER,
      casterName: 'Adept Lyra',
      psylinkLevel: 4,
      casterPsyfocus: 80,
      casterNeuralHeat: 55,
      casterMaxNeuralHeat: 60,
      allowEntropyOverload: false,
    });
    check(
      !lowLinkPsy.result.ok &&
        lowLinkPsy.result.rolledBack &&
        !lowFocusPsy.result.ok &&
        lowFocusPsy.result.rolledBack &&
        !overHeatPsy.result.ok &&
        overHeatPsy.result.rolledBack,
      'Tactical psycasts strictly roll back on low Psylink level, insufficient Psyfocus, or Neural Heat cap'
    );

    // Cast Waterskip legitimately (with Void Monolith neural heat strain applied!)
    const voidStrainEval = evaluateVoidPsychicResonance({
      monolithLevel: 3,
      bioferriteHarvesters: 2,
      activeMemes: ['transhumanist'],
    });
    const waterskipCast = deployBossTacticalPsycast(bossState, {
      psycastId: 'waterskip',
      casterId: COL_ID_32_PSYCASTER,
      casterName: 'Adept Lyra',
      psylinkLevel: 5,
      casterPsyfocus: 80,
      casterNeuralHeat: 10,
      casterMaxNeuralHeat: 90,
      voidNeuralHeatGainMult: voidStrainEval.neuralHeatGainMult,
    });
    bossState = waterskipCast.state;
    collectedUserFacingStrings.push(waterskipCast.result.summary);
    check(
      waterskipCast.result.ok &&
        waterskipCast.result.hellfireDoused &&
        waterskipCast.result.psyfocusSpent === BOSS_TACTICAL_PSYCAST_CATALOG.waterskip.psyfocusCost &&
        waterskipCast.result.neuralHeatAdded > BOSS_TACTICAL_PSYCAST_CATALOG.waterskip.neuralHeatCost &&
        bossState.activeBoss!.hellfireDousedThisTurn,
      'Waterskip deducts real Psyfocus + Void-strained Neural Heat and douses Diabolus Hellfire'
    );

    const dousedRound = engageMechanoidBossAssault(bossState, {
      colonists: eliteSquad.slice(0, 2),
      rounds: 1,
    });
    bossState = dousedRound.state;
    check(
      dousedRound.result.ok &&
        dousedRound.result.hellfireFired &&
        dousedRound.result.hellfireWasDoused &&
        dousedRound.result.hellfireRawAoEDamage === DIABOLUS_HELLFIRE_DOUSED_SPLASH_DAMAGE &&
        dousedRound.result.hellfireRawAoEDamage < undousedRound.result.hellfireRawAoEDamage,
      'Waterskip-doused Diabolus Hellfire drops AoE heat blast from 58 to 18 steam splash without nerfing boss base catalog stats'
    );

    // Test EMP strike + EMP Adaptation anti-cheese!
    const emp1 = strikeBossWithEmp(bossState, {
      deliveryMode: 'emp_shell',
      operatorName: 'Sergeant Hale',
    });
    bossState = emp1.state;
    collectedUserFacingStrings.push(emp1.result.summary);
    check(
      emp1.result.ok &&
        emp1.result.bossStunned &&
        !emp1.result.bossResistedByAdaptation &&
        emp1.result.bossEmpAdaptedUntilDay > bossState.day &&
        emp1.result.empShellsSpent === 1 &&
        emp1.result.silverSpent === 25,
      'First EMP strike stuns Diabolus, sets EMP Adaptation window, and deducts paid EMP shell + silver'
    );

    const empCheese = strikeBossWithEmp(bossState, {
      deliveryMode: 'emp_shell',
      operatorName: 'Sergeant Hale',
    });
    bossState = empCheese.state;
    collectedUserFacingStrings.push(empCheese.result.summary);
    check(
      empCheese.result.ok &&
        !empCheese.result.bossStunned &&
        empCheese.result.bossResistedByAdaptation &&
        empCheese.result.empShellsSpent === 1 &&
        bossState.counters.empAdaptationsTriggered >= 1,
      'EMP Adaptation anti-cheese: immediate second EMP strike is resisted while still spending EMP ammo'
    );

    // Defeat Diabolus with Cross-DLC Squad + Allied Biotech Combat Mechs
    const diabFinish = engageMechanoidBossAssault(bossState, {
      colonists: eliteSquad,
      friendlyMechs: [
        { mechId: 'mech-tunneler-01', mechType: 'tunneler' },
        { mechId: 'mech-scorcher-01', mechType: 'scorcher' },
      ],
      rounds: 6,
    });
    bossState = diabFinish.state;
    collectedUserFacingStrings.push(diabFinish.result.summary);
    check(
      diabFinish.result.ok &&
        diabFinish.result.bossDefeated &&
        diabFinish.result.droppedChip === 'signal_chip' &&
        bossState.chips.signal_chip === 1 &&
        bossState.unlocks.warqueenTier &&
        bossState.activeBoss === null &&
        diabFinish.result.wreckageIdCreated !== null,
      'Defeating Diabolus drops Signal Chip, unlocks Tier 2 Warqueen, and spawns boss wreckage'
    );

    // Salvage Diabolus wreckage & prove ZERO ARBITRAGE
    const salvDiab = salvageBossWreckage(bossState, {
      wreckageId: diabFinish.result.wreckageIdCreated!,
      crafterName: 'Smith Toma',
      craftingSkill: 20, // Max skill worst-case for arbitrage check!
    });
    bossState = salvDiab.state;
    collectedUserFacingStrings.push(salvDiab.result.summary, salvDiab.result.arbitrageAudit?.summary ?? '');
    check(
      salvDiab.result.ok &&
        salvDiab.result.toolingSilverSpent === diabSpec.salvage.toolingSilverCost &&
        salvDiab.result.arbitrageAudit !== null &&
        salvDiab.result.arbitrageAudit.isZeroArbitrage &&
        salvDiab.result.arbitrageAudit.netMarginSilver < 0 &&
        salvDiab.result.arbitrageAudit.spreadRatio >= ZERO_ARBITRAGE_MIN_SPREAD_RATIO,
      `Diabolus wreckage salvage strictly passes zero-arbitrage even at skill 20 (margin=${salvDiab.result.arbitrageAudit?.netMarginSilver}, spread=${salvDiab.result.arbitrageAudit?.spreadRatio})`
    );

    // Reject double salvage atomically
    const doubleSalv = salvageBossWreckage(bossState, {
      wreckageId: diabFinish.result.wreckageIdCreated!,
    });
    check(!doubleSalv.result.ok && doubleSalv.result.rolledBack, 'Already-salvaged boss wreckage cannot be salvaged twice');

    // Verify all 3 bosses strictly pass zero-arbitrage at maximum possible theoretical yield!
    for (const bId of MECHANOID_BOSS_IDS) {
      const bSpec = MECHANOID_BOSS_CATALOG[bId];
      const maxAudit = verifyBossSalvageZeroArbitrage(
        bId,
        {
          steel: bSpec.salvage.maxSteel,
          component: bSpec.salvage.maxComponent,
          plasteel: bSpec.salvage.maxPlasteel,
        },
        bSpec.salvage.toolingSilverCost
      );
      check(
        maxAudit.isZeroArbitrage &&
          maxAudit.netMarginSilver < 0 &&
          maxAudit.spreadRatio >= ZERO_ARBITRAGE_MIN_SPREAD_RATIO,
        `Max theoretical salvage for ${bId} must strictly satisfy zero arbitrage (net=${maxAudit.netMarginSilver}, spread=${maxAudit.spreadRatio})`
      );
    }

    // ── TIER 2: Summon Warqueen (unlocked by signal_chip!), Test War Urchin Waves, EMP Suppression, Skip/Stun Psycasts, Defeat
    const sumWq = summonMechanoidBoss(bossState, {
      bossId: 'warqueen_boss',
      hasXenoLab: true,
      mechanitorName: 'Mechanitor Kael',
    });
    bossState = sumWq.state;
    collectedUserFacingStrings.push(sumWq.result.summary);
    check(
      sumWq.result.ok &&
        bossState.activeBoss !== null &&
        bossState.activeBoss.bossId === 'warqueen_boss' &&
        bossState.activeBoss.escorts.length === 3 &&
        sumWq.result.steelSpent === 40 &&
        sumWq.result.componentSpent === 3,
      'Warqueen summons once signal_chip >= 1, deducting 40 steel + 3 component and spawning 2 Lancers + 1 Scyther'
    );

    // Unsuppressed Warqueen spawns War Urchin wave (3 War Urchins!) during assault
    const wqWave1 = engageMechanoidBossAssault(bossState, {
      colonists: eliteSquad.slice(0, 1),
      rounds: 1,
    });
    bossState = wqWave1.state;
    check(
      wqWave1.result.ok &&
        wqWave1.result.warUrchinsSpawned === 3 &&
        bossState.activeBoss !== null &&
        bossState.activeBoss.warUrchinWavesSpawned === 1 &&
        bossState.activeBoss.escorts.filter((e) => e.unitType === 'war_urchin').length === 3,
      'Unsuppressed Warqueen deploys Wave 1 of 3 War Urchins'
    );

    // Daily step while unsuppressed spawns Wave 2 (3 more War Urchins!)
    const wqDaily = stepCrossDlcSynergyDaily(bossState, { days: 1 });
    bossState = wqDaily.state;
    collectedUserFacingStrings.push(wqDaily.report.summary, ...wqDaily.report.bossTickEvents);
    check(
      wqDaily.report.warUrchinsSpawnedDaily === 3 &&
        bossState.activeBoss !== null &&
        bossState.activeBoss.warUrchinWavesSpawned === 2,
      'Unsuppressed Warqueen spawns Wave 2 (3 War Urchins) during daily step'
    );

    // EMP strike suppresses Warqueen Wave 3 during EMP-stunned round + Skip/Stun counter escorts
    const wqEmp = strikeBossWithEmp(bossState, { deliveryMode: 'emp_launcher' });
    bossState = wqEmp.state;
    const wqSkip = deployBossTacticalPsycast(bossState, {
      psycastId: 'skip',
      casterId: COL_ID_32_PSYCASTER,
      casterName: 'Adept Lyra',
      psylinkLevel: 5,
      casterPsyfocus: 90,
      casterNeuralHeat: 0,
      casterMaxNeuralHeat: 100,
    });
    bossState = wqSkip.state;
    const wqStun = deployBossTacticalPsycast(bossState, {
      psycastId: 'stun',
      casterId: COL_ID_32_PSYCASTER,
      casterName: 'Adept Lyra',
      psylinkLevel: 5,
      casterPsyfocus: wqSkip.result.casterPsyfocusAfter,
      casterNeuralHeat: wqSkip.result.casterNeuralHeatAfter,
      casterMaxNeuralHeat: 100,
    });
    bossState = wqStun.state;
    collectedUserFacingStrings.push(wqSkip.result.summary, wqStun.result.summary);
    check(
      wqEmp.result.bossStunned &&
        wqSkip.result.ok &&
        wqSkip.result.escortsAffected >= 1 &&
        wqStun.result.ok &&
        wqStun.result.escortsAffected >= 1,
      'EMP launcher stuns Warqueen while Skip and Stun psycasts disrupt Warqueen escorts'
    );

    const wqSuppressedRound = engageMechanoidBossAssault(bossState, {
      colonists: eliteSquad.slice(0, 2),
      rounds: 1,
    });
    bossState = wqSuppressedRound.state;
    check(
      wqSuppressedRound.result.warUrchinsSpawned === 0 &&
        wqSuppressedRound.result.warUrchinWaveSuppressedByEmp &&
        bossState.activeBoss !== null &&
        bossState.activeBoss.warUrchinWavesSpawned === 2,
      'EMP-stunned Warqueen is suppressed from spawning Wave 3 War Urchins'
    );

    // Defeat Warqueen -> Powerfocus Chip unlocks Tier 3!
    const wqFinish = engageMechanoidBossAssault(bossState, {
      colonists: eliteSquad,
      friendlyMechs: [
        { mechId: 'mech-diabolus-01', mechType: 'diabolus' },
        { mechId: 'mech-tunneler-02', mechType: 'tunneler' },
      ],
      rounds: 8,
    });
    bossState = wqFinish.state;
    check(
      wqFinish.result.ok &&
        wqFinish.result.bossDefeated &&
        wqFinish.result.droppedChip === 'powerfocus_chip' &&
        bossState.chips.powerfocus_chip === 1 &&
        bossState.unlocks.apocritonTier,
      'Defeating Warqueen drops Powerfocus Chip and unlocks Tier 3 Apocriton'
    );

    // ── TIER 3: Summon Apocriton, Test -14 Psychic Hate, Berserk Psycast, 1-Time Resurrection, Defeat & Apex Unlock
    const sumApo = summonMechanoidBoss(bossState, {
      bossId: 'apocriton_boss',
      hasCommsConsole: true,
      mechanitorName: 'Mechanitor Kael',
    });
    bossState = sumApo.state;
    collectedUserFacingStrings.push(sumApo.result.summary);
    check(
      sumApo.result.ok &&
        bossState.activeBoss !== null &&
        bossState.activeBoss.bossId === 'apocriton_boss' &&
        bossState.activeBoss.escorts.length === 4 &&
        bossState.activeBoss.resurrectionChargesRemaining === 1 &&
        bossState.activeBoss.psychicHateActive &&
        sumApo.result.steelSpent === 60 &&
        sumApo.result.componentSpent === 4 &&
        sumApo.result.silverSpent === 150,
      'Apocriton summons once powerfocus_chip >= 1, deducting 60 steel + 4 comp + 150 silver with 4 escorts, 1 resurrection charge & Psychic Hate'
    );

    // Daily step broadcasts -14 Psychic Hate
    const apoDaily = stepCrossDlcSynergyDaily(bossState, { days: 1 });
    bossState = apoDaily.state;
    check(
      apoDaily.report.psychicHateMoodPenalty === -14,
      'Active Apocriton broadcasts exact -14 Psychic Hate wave daily'
    );

    // Cast Berserk psycast turning Apocriton escorts on each other
    const apoBerserk = deployBossTacticalPsycast(bossState, {
      psycastId: 'berserk',
      casterId: COL_ID_32_PSYCASTER,
      casterName: 'Adept Lyra',
      psylinkLevel: 6,
      casterPsyfocus: 95,
      casterNeuralHeat: 0,
      casterMaxNeuralHeat: 110,
    });
    bossState = apoBerserk.state;
    collectedUserFacingStrings.push(apoBerserk.result.summary);
    check(
      apoBerserk.result.ok &&
        apoBerserk.result.escortsAffected === 2 &&
        apoBerserk.result.berserkFriendlyFireDamage >= 0,
      'Berserk psycast turns 2 Apocriton escorts against each other for real Psyfocus & Neural Heat cost'
    );

    // Trigger Apocriton's 1-time escort resurrection during combat!
    // Pre-weaken 2 Scyther escorts to ensure they fall during Round 1 while Apocriton survives
    let resState = deserializeCrossDlcSynergyFromSave(serializeCrossDlcSynergyForSave(bossState));
    const scythers = resState.activeBoss!.escorts.filter((e) => e.unitType === 'scyther');
    for (const s of scythers) {
      s.hp = 10;
    }
    const apoResRound = engageMechanoidBossAssault(resState, {
      colonists: [
        {
          colonistId: COL_ID_32_VANGUARD,
          colonistName: 'Mira Vance',
          combatRole: 'ranged',
          weaponQuality: 'masterwork',
          powerArmorTier: 'marine',
          baseWeaponDamage: 30,
          baseArmorPenetration: 0.45,
        },
        {
          colonistId: COL_ID_32_CHAMPION,
          colonistName: 'Sir Gareth',
          combatRole: 'melee',
          weaponQuality: 'legendary',
          powerArmorTier: 'cataphract',
          genes: ['strong_melee', 'robust'],
          bionics: ['bionic_arm'],
          baseWeaponDamage: 40,
          baseArmorPenetration: 0.50,
        },
      ],
      rounds: 2,
    });
    resState = apoResRound.state;
    check(
      apoResRound.result.psychicHateMoodPenaltyApplied === -14 &&
        apoResRound.result.escortsResurrectedByApocriton >= 1 &&
        resState.activeBoss !== null &&
        resState.activeBoss.resurrectionChargesRemaining === 0,
      `Apocriton triggers 1-time escort resurrection (revived=${apoResRound.result.escortsResurrectedByApocriton}, chargesLeft=${resState.activeBoss?.resurrectionChargesRemaining})`
    );

    // Second engagement must NOT resurrect a second time (strictly 1-time!)
    if (resState.activeBoss) {
      for (const e of resState.activeBoss.escorts) {
        if (e.alive) e.hp = 5;
      }
      const apoNoSecondRes = engageMechanoidBossAssault(resState, {
        colonists: eliteSquad.slice(0, 2),
        rounds: 1,
      });
      check(
        apoNoSecondRes.result.escortsResurrectedByApocriton === 0,
        'Apocriton cannot resurrect escorts a second time once its single charge is spent'
      );
    }

    // Defeat Apocriton -> Nano Structuring Chip unlocks Apex Archotech & Atomizer Overclock!
    const apoFinish = engageMechanoidBossAssault(bossState, {
      colonists: eliteSquad,
      friendlyMechs: [
        { mechId: 'mech-diabolus-02', mechType: 'diabolus' },
        { mechId: 'mech-diabolus-03', mechType: 'diabolus' },
        { mechId: 'mech-tunneler-03', mechType: 'tunneler' },
      ],
      rounds: 8,
    });
    bossState = apoFinish.state;
    collectedUserFacingStrings.push(apoFinish.result.summary);
    check(
      apoFinish.result.ok &&
        apoFinish.result.bossDefeated &&
        apoFinish.result.droppedChip === 'nano_structuring_chip' &&
        bossState.chips.nano_structuring_chip === 1 &&
        bossState.unlocks.apexArchotechOverclock &&
        bossState.unlocks.atomizerOverclock,
      'Defeating Apocriton drops Nano Structuring Chip unlocking Apex Archotech and Atomizer Overclock'
    );

    // Verify weak unarmored squad suffers genuine unnerfed wounds/downs against Diabolus!
    const weakTestState = summonMechanoidBoss(
      createCrossDlcSynergyState({
        seed: 6799,
        day: 20,
        resources: { steel: 50, component: 5 },
      }),
      { bossId: 'diabolus_boss', hasCommsConsole: true }
    ).state;
    const weakAssault = engageMechanoidBossAssault(weakTestState, {
      colonists: [
        {
          colonistId: COL_ID_32_VANGUARD,
          colonistName: 'Fragile Scout',
          gearQuality: 'awful',
          powerArmorTier: 'cloth',
          genes: ['delicate', 'wimp'],
          baseWeaponDamage: 12,
          baseArmorPenetration: 0.10,
          baseHp: 85,
        },
        {
          colonistId: COL_ID_32_MEDIC,
          colonistName: 'Unarmored Rookie',
          gearQuality: 'poor',
          powerArmorTier: 'cloth',
          genes: ['delicate'],
          baseWeaponDamage: 14,
          baseArmorPenetration: 0.12,
          baseHp: 85,
        },
      ],
      rounds: 3,
    });
    check(
      !weakAssault.result.bossDefeated &&
        weakAssault.result.colonistOutcomes.some((c) => c.damageTaken >= 20) &&
        weakAssault.result.colonistOutcomes.some((c) => c.downed) &&
        weakAssault.state.counters.totalColonistDowns >= 1,
      'Unprepared fragile colonists suffer real wounds and downs against unnerfed Diabolus (zero enemy nerfs)'
    );

    // ========================================================================
    // 4. PILLAR 4: Anomaly Void Monolith x Ideology x Royalty Psycasts Resonance
    // ========================================================================
    const dormantVoid = evaluateVoidPsychicResonance({
      monolithLevel: 0,
      bioferriteHarvesters: 0,
      activeMemes: ['flesh_purity'],
    });
    check(
      dormantVoid.psyfocusRegenBonusPct === 0 &&
        dormantVoid.darkResearchSpeedBonusPct === 0 &&
        dormantVoid.neuralHeatStrainPct === 0 &&
        dormantVoid.faithTensionMoodDelta === 0,
      'Dormant Monolith (Lv 0) applies 0% bonuses, 0% strain, and 0 mood tension'
    );

    const voidLv1Flesh = evaluateVoidPsychicResonance({
      monolithLevel: 1,
      bioferriteHarvesters: 0,
      activeMemes: ['flesh_purity'],
    });
    const voidLv3Collectivist = evaluateVoidPsychicResonance({
      monolithLevel: 3,
      bioferriteHarvesters: 3,
      activeMemes: ['flesh_purity', 'collectivist'],
    });
    const voidLv1Trans = evaluateVoidPsychicResonance({
      monolithLevel: 1,
      bioferriteHarvesters: 0,
      activeMemes: ['transhumanist'],
    });
    const voidLv3Trans = evaluateVoidPsychicResonance({
      monolithLevel: 3,
      bioferriteHarvesters: 3,
      activeMemes: ['transhumanist'],
    });
    collectedUserFacingStrings.push(
      dormantVoid.summary,
      voidLv1Flesh.summary,
      voidLv3Collectivist.summary,
      voidLv1Trans.summary,
      voidLv3Trans.summary
    );

    check(
      voidLv1Flesh.psyfocusRegenBonusPct >= 10 &&
        voidLv3Collectivist.psyfocusRegenBonusPct <= 25 &&
        voidLv3Collectivist.psyfocusRegenBonusPct > voidLv1Flesh.psyfocusRegenBonusPct,
      `Monolith Lv 1..3 + Harvesters boost Psyfocus regen strictly within +10..+25% (lv1=${voidLv1Flesh.psyfocusRegenBonusPct}%, lv3=${voidLv3Collectivist.psyfocusRegenBonusPct}%)`
    );
    check(
      voidLv1Flesh.darkResearchSpeedBonusPct >= 12 &&
        voidLv3Collectivist.darkResearchSpeedBonusPct <= 30 &&
        voidLv3Collectivist.darkResearchSpeedBonusPct > voidLv1Flesh.darkResearchSpeedBonusPct,
      `Monolith Lv 1..3 + Harvesters boost Dark Research speed strictly within +12..+30% (lv1=${voidLv1Flesh.darkResearchSpeedBonusPct}%, lv3=${voidLv3Collectivist.darkResearchSpeedBonusPct}%)`
    );
    check(
      voidLv1Flesh.neuralHeatStrainPct >= 6 &&
        voidLv3Collectivist.neuralHeatStrainPct <= 15 &&
        voidLv3Collectivist.neuralHeatStrainPct > voidLv1Flesh.neuralHeatStrainPct,
      `Monolith Lv 1..3 + Harvesters impose real Neural Heat strain strictly within +6..+15% (lv1=${voidLv1Flesh.neuralHeatStrainPct}%, lv3=${voidLv3Collectivist.neuralHeatStrainPct}%)`
    );
    check(
      voidLv1Flesh.faithTensionMoodDelta <= -3 &&
        voidLv1Flesh.faithTensionMoodDelta >= -8 &&
        voidLv3Collectivist.faithTensionMoodDelta === -8 &&
        voidLv3Collectivist.faithTensionKind === 'void_dread',
      `Flesh Purity / Collectivist suffer -3..-8 Void Dread (lv1=${voidLv1Flesh.faithTensionMoodDelta}, lv3=${voidLv3Collectivist.faithTensionMoodDelta})`
    );
    check(
      voidLv1Trans.faithTensionMoodDelta >= 3 &&
        voidLv1Trans.faithTensionMoodDelta <= 6 &&
        voidLv3Trans.faithTensionMoodDelta === 6 &&
        voidLv3Trans.faithTensionKind === 'eldritch_fascination',
      `Transhumanist gains +3..+6 Eldritch Fascination (lv1=${voidLv1Trans.faithTensionMoodDelta}, lv3=${voidLv3Trans.faithTensionMoodDelta})`
    );

    // Psychic Ward Consecration: strict prerequisite & cost rollback checks
    let wardState = createCrossDlcSynergyState({
      seed: 6704,
      day: 25,
      resources: { silver: 300, bioferrite: 40 },
    });

    const wardNoGuide = performPsychicWardConsecration(wardState, {
      hasMoralGuide: false,
      moralGuideId: COL_ID_32_GUIDE,
      moralGuideName: 'Sister Elena',
      enshrinedRelicCount: 2,
    });
    const wardNoRelic = performPsychicWardConsecration(wardState, {
      hasMoralGuide: true,
      moralGuideId: COL_ID_32_GUIDE,
      moralGuideName: 'Sister Elena',
      enshrinedRelicCount: 0,
    });
    const wardBroke = performPsychicWardConsecration(
      createCrossDlcSynergyState({ seed: 6704, day: 25, resources: { silver: 40, bioferrite: 5 } }),
      {
        hasMoralGuide: true,
        moralGuideId: COL_ID_32_GUIDE,
        moralGuideName: 'Sister Elena',
        enshrinedRelicCount: 2,
      }
    );
    collectedUserFacingStrings.push(wardNoGuide.result.summary, wardNoRelic.result.summary, wardBroke.result.summary);
    check(
      !wardNoGuide.result.ok &&
        wardNoGuide.result.rolledBack &&
        !wardNoRelic.result.ok &&
        wardNoRelic.result.rolledBack &&
        !wardBroke.result.ok &&
        wardBroke.result.rolledBack &&
        wardNoGuide.state.resources.silver === 300 &&
        wardNoGuide.state.resources.bioferrite === 40,
      'Psychic Ward Consecration rolls back atomically if Moral Guide, Enshrined Relic, silver, or bioferrite is missing'
    );

    // Perform paid 4-day Psychic Ward Consecration
    const wardPaid = performPsychicWardConsecration(wardState, {
      hasMoralGuide: true,
      moralGuideId: COL_ID_32_GUIDE,
      moralGuideName: 'Sister Elena',
      enshrinedRelicCount: 2,
    });
    wardState = wardPaid.state;
    collectedUserFacingStrings.push(wardPaid.result.summary);
    check(
      wardPaid.result.ok &&
        wardPaid.result.durationDays === VOID_WARD_DURATION_DAYS &&
        wardPaid.result.silverSpent === VOID_WARD_SILVER_COST &&
        wardPaid.result.bioferriteSpent === VOID_WARD_BIOFERRITE_COST &&
        wardState.resources.silver === 300 - VOID_WARD_SILVER_COST &&
        wardState.resources.bioferrite === 40 - VOID_WARD_BIOFERRITE_COST &&
        wardState.voidWard.activeDaysRemaining === 4 &&
        wardState.voidWard.moralGuideId === COL_ID_32_GUIDE &&
        wardPaid.result.containmentStabilityBonusPct >= 18,
      'Paid Psychic Ward Consecration deducts 75 silver + 12 bioferrite, lasts 4 days, stabilizes containment, and preserves 32-char moralGuideId'
    );

    // Cooldown prevents free spam stacking
    const wardSpam = performPsychicWardConsecration(wardState, {
      hasMoralGuide: true,
      moralGuideId: COL_ID_32_GUIDE,
      moralGuideName: 'Sister Elena',
      enshrinedRelicCount: 2,
    });
    check(!wardSpam.result.ok && wardSpam.result.rolledBack, 'Psychic Ward Consecration enforces cooldown');

    // While ward is active, Void Dread is calmed to 0 and containment stability turns positive
    const calmedVoid = evaluateVoidPsychicResonance({
      monolithLevel: 3,
      bioferriteHarvesters: 3,
      activeMemes: ['flesh_purity', 'collectivist'],
      wardConsecratedDaysRemaining: wardState.voidWard.activeDaysRemaining,
      wardContainmentBonusPct: wardState.voidWard.containmentStabilityBonusPct,
    });
    check(
      calmedVoid.wardActive &&
        calmedVoid.faithTensionMoodDelta === 0 &&
        calmedVoid.faithTensionKind === 'ward_calmed' &&
        calmedVoid.containmentStabilityDeltaPct > 0 &&
        calmedVoid.neuralHeatStrainPct > 0,
      'Active Psychic Ward calms Void Dread to 0 and stabilizes containment while preserving authentic Neural Heat strain'
    );

    // Advance 3 days -> still active (1 day left); advance 1 more day -> expires and Void Dread returns!
    const day3Ward = stepCrossDlcSynergyDaily(wardState, {
      days: 3,
      voidInput: { monolithLevel: 3, bioferriteHarvesters: 2, activeMemes: ['flesh_purity'] },
    });
    check(
      day3Ward.state.voidWard.activeDaysRemaining === 1 &&
        !day3Ward.report.voidWardExpired &&
        day3Ward.report.voidResonance?.faithTensionMoodDelta === 0,
      'Psychic Ward remains active through Day 3 with Void Dread calmed'
    );

    const day4Ward = stepCrossDlcSynergyDaily(day3Ward.state, {
      days: 1,
      voidInput: { monolithLevel: 3, bioferriteHarvesters: 2, activeMemes: ['flesh_purity'] },
    });
    check(
      day4Ward.state.voidWard.activeDaysRemaining === 0 &&
        day4Ward.report.voidWardExpired &&
        (day4Ward.report.voidResonance?.faithTensionMoodDelta ?? 0) <= -3,
      'Psychic Ward expires after 4 days and Void Dread resumes honestly'
    );

    // ========================================================================
    // 5. PILLAR 5: Rich (< 2.5 KB) & Compact Wire (<= 850 B) Lossless Save,
    //    32-Char IDs, Legacy/Sparse Handling, Determinism & Plain English Audit
    // ========================================================================
    // Build a richly populated state exercising ALL subsystems simultaneously
    let fullState = createCrossDlcSynergyState({
      seed: 6789,
      day: 32,
      resources: {
        silver: 840,
        honor: 7,
        steel: 220,
        component: 18,
        plasteel: 35,
        empShells: 6,
        bioferrite: 45,
      },
      chips: {
        signal_chip: 1,
        powerfocus_chip: 1,
        nano_structuring_chip: 0,
      },
    });
    fullState = registerCourtSchismCrisis(fullState, {
      nobles: [
        {
          colonistId: COL_ID_32_SCHEMER,
          colonistName: 'Baron Cassian',
          royaltyRank: 'baron',
          isSchemer: true,
          ideologyCertaintyPct: 31,
          royalDiscontentMoodDelta: -9,
        },
      ],
    }).state;
    fullState = performPsychicWardConsecration(fullState, {
      hasMoralGuide: true,
      moralGuideId: COL_ID_32_GUIDE,
      moralGuideName: 'Sister Elena',
      enshrinedRelicCount: 3,
    }).state;
    fullState = summonMechanoidBoss(fullState, {
      bossId: 'apocriton_boss',
      hasCommsConsole: true,
      mechanitorName: 'Mechanitor Kael',
    }).state;
    fullState = strikeBossWithEmp(fullState, {
      deliveryMode: 'emp_shell',
      operatorName: 'Sergeant Hale',
    }).state;
    fullState = engageMechanoidBossAssault(fullState, {
      colonists: [
        {
          colonistId: COL_ID_32_VANGUARD,
          colonistName: 'Mira Vance',
          gearQuality: 'excellent',
          powerArmorTier: 'marine',
          genes: ['robust'],
          bionics: ['bionic_eye'],
          royaltyRank: 'knight',
        },
      ],
      rounds: 1,
    }).state;

    const digest = getCrossDlcSynergyDigest(fullState);
    collectedUserFacingStrings.push(
      digest.headline,
      digest.bossSummary,
      digest.chipUnlockSummary,
      digest.courtSummary,
      digest.voidWardSummary,
      ...digest.alerts,
      ...digest.chronicleLines
    );

    const richJson = serializeCrossDlcSynergyForSave(fullState);
    richBytesObserved = getCrossDlcSynergySaveBytes(fullState);
    const compactJson = serializeCrossDlcSynergyForSave(fullState, { compact: true });
    compactBytesObserved = getCrossDlcSynergySaveBytes(fullState, { compact: true });
    const compactAltJson = serializeCrossDlcSynergyForSave(fullState, 'compact');

    check(
      compactJson === compactAltJson,
      'serializeCrossDlcSynergyForSave supports both { compact: true } and "compact" shorthand identically'
    );
    check(
      richBytesObserved <= CROSS_DLC_SYNERGY_RICH_SAVE_MAX_BYTES &&
        richBytesObserved === digest.richSaveBytes,
      `Rich save must be <= ${CROSS_DLC_SYNERGY_RICH_SAVE_MAX_BYTES} B (got ${richBytesObserved} B)`
    );
    check(
      compactBytesObserved <= CROSS_DLC_SYNERGY_COMPACT_SAVE_MAX_BYTES &&
        compactBytesObserved === digest.compactSaveBytes,
      `Compact wire save must be <= ${CROSS_DLC_SYNERGY_COMPACT_SAVE_MAX_BYTES} B (got ${compactBytesObserved} B)`
    );

    // Lossless Rich Round-Trip Verification
    const restoredRich = deserializeCrossDlcSynergyFromSave(richJson);
    check(
      restoredRich.seed === fullState.seed &&
        restoredRich.day === fullState.day &&
        restoredRich.resources.silver === fullState.resources.silver &&
        restoredRich.resources.bioferrite === fullState.resources.bioferrite &&
        restoredRich.chips.signal_chip === fullState.chips.signal_chip &&
        restoredRich.chips.powerfocus_chip === fullState.chips.powerfocus_chip &&
        restoredRich.unlocks.apocritonTier === fullState.unlocks.apocritonTier &&
        restoredRich.activeBoss?.id === fullState.activeBoss?.id &&
        restoredRich.activeBoss?.hp === fullState.activeBoss?.hp &&
        restoredRich.activeBoss?.empAdaptedUntilDay === fullState.activeBoss?.empAdaptedUntilDay &&
        restoredRich.activeBoss?.escorts.length === fullState.activeBoss?.escorts.length &&
        restoredRich.activeSchism?.instigatorId === COL_ID_32_SCHEMER &&
        restoredRich.voidWard.moralGuideId === COL_ID_32_GUIDE &&
        restoredRich.voidWard.activeDaysRemaining === fullState.voidWard.activeDaysRemaining &&
        restoredRich.chronicle.length === fullState.chronicle.length,
      'Rich save/reload round-trip is 100% lossless including full 32-char colonist IDs'
    );

    // Lossless Compact Wire Round-Trip Verification
    const restoredCompact = deserializeCrossDlcSynergyFromSave(compactJson);
    check(
      restoredCompact.seed === fullState.seed &&
        restoredCompact.day === fullState.day &&
        restoredCompact.resources.silver === fullState.resources.silver &&
        restoredCompact.chips.powerfocus_chip === fullState.chips.powerfocus_chip &&
        restoredCompact.unlocks.apocritonTier === true &&
        restoredCompact.activeBoss?.bossId === 'apocriton_boss' &&
        restoredCompact.activeBoss?.hp === fullState.activeBoss?.hp &&
        restoredCompact.activeBoss?.empAdaptedUntilDay === fullState.activeBoss?.empAdaptedUntilDay &&
        restoredCompact.activeBoss?.escorts.length === fullState.activeBoss?.escorts.length &&
        restoredCompact.activeSchism?.instigatorId === COL_ID_32_SCHEMER &&
        restoredCompact.voidWard.moralGuideId === COL_ID_32_GUIDE &&
        restoredCompact.voidWard.activeDaysRemaining === 4,
      'Compact wire save/reload round-trip (<= 850 B) losslessly preserves progression, boss state, EMP adaptation, and full 32-char IDs'
    );

    // Max-stress synthetic state (Warqueen + 12 escorts + 6 wreckages + 6 casualties + 6 chronicle + schism + ward)
    let stressState: CrossDlcSynergyState = createCrossDlcSynergyState({
      seed: 9999,
      day: 88,
      resources: { silver: 9500, honor: 25, steel: 2400, component: 95, plasteel: 400, empShells: 20, bioferrite: 300 },
      chips: { signal_chip: 3, powerfocus_chip: 2, nano_structuring_chip: 1 },
    });
    stressState = registerCourtSchismCrisis(stressState, {
      nobles: [
        {
          colonistId: COL_ID_32_SCHEMER,
          colonistName: 'Archduke Bartholomew',
          royaltyRank: 'count',
          isSchemer: true,
          ideologyCertaintyPct: 12,
          royalDiscontentMoodDelta: -12,
        },
      ],
    }).state;
    stressState = performPsychicWardConsecration(stressState, {
      hasMoralGuide: true,
      moralGuideId: COL_ID_32_GUIDE,
      moralGuideName: 'High Preceptor Aurelia',
      enshrinedRelicCount: 3,
    }).state;
    stressState = summonMechanoidBoss(stressState, {
      bossId: 'warqueen_boss',
      hasCommsConsole: true,
      mechanitorName: 'Grand Mechanitor Vance',
    }).state;
    // Spawn all 3 War Urchin waves -> 12 total escorts!
    stressState = stepCrossDlcSynergyDaily(stressState, { days: 3 }).state;
    // Inject max 6 wreckages + 6 casualties with full 32-char IDs
    for (let i = 0; i < 6; i += 1) {
      stressState.bossWreckages.push({
        id: `bwk_stress_record_000000000000_${i}`,
        bossId: MECHANOID_BOSS_IDS[i % 3]!,
        defeatedDay: 60 + i,
        integrityPct: 80 + i,
        salvaged: i % 2 === 0,
      });
      stressState.recentCasualties.push({
        colonistId: `col_stress_unit_${String(i).padStart(16, '0')}`,
        colonistName: `Vanguard Defender ${i + 1}`,
        day: 80 + i,
        sourceLabel: 'Apocriton Psychic Dreadnought',
        damageTaken: 42 + i,
        downed: i % 2 === 1,
      });
    }
    stressRichBytes = getCrossDlcSynergySaveBytes(stressState, { compact: false });
    stressCompactBytes = getCrossDlcSynergySaveBytes(stressState, { compact: true });
    check(
      stressRichBytes <= CROSS_DLC_SYNERGY_RICH_SAVE_MAX_BYTES &&
        stressCompactBytes <= CROSS_DLC_SYNERGY_COMPACT_SAVE_MAX_BYTES,
      `Max-stress 12-escort synthetic state enforces BOTH rich <= 2500 B (${stressRichBytes} B) and compact <= 850 B (${stressCompactBytes} B)`
    );

    const restoredStressCompact = deserializeCrossDlcSynergyFromSave(
      serializeCrossDlcSynergyForSave(stressState, { compact: true })
    );
    check(
      restoredStressCompact.activeSchism?.instigatorId === COL_ID_32_SCHEMER &&
        restoredStressCompact.voidWard.moralGuideId === COL_ID_32_GUIDE &&
        restoredStressCompact.activeBoss?.warUrchinWavesSpawned === 3,
      'Max-stress compact wire save preserves exact 32-char IDs and 3 War Urchin waves under 850 B cap'
    );

    // Legacy / sparse / wrapped / malformed deserialization safety
    const fromWrapped = deserializeCrossDlcSynergyFromSave({ p: compactJson });
    const fromLegacySparse = deserializeCrossDlcSynergyFromSave({
      day: 19,
      chips: { signal_chip: 1 },
      resources: { silver: 420 },
    });
    const fromCorrupt = deserializeCrossDlcSynergyFromSave('{bad-json');
    const fromNull = deserializeCrossDlcSynergyFromSave(null);
    check(
      fromWrapped.day === fullState.day &&
        fromWrapped.activeSchism?.instigatorId === COL_ID_32_SCHEMER &&
        fromLegacySparse.day === 19 &&
        fromLegacySparse.chips.signal_chip === 1 &&
        fromLegacySparse.unlocks.warqueenTier &&
        fromLegacySparse.resources.silver === 420 &&
        fromCorrupt.day === 1 &&
        fromNull.day === 1,
      'Deserialization cleanly handles { p } wrappers, legacy/sparse objects, null, and malformed JSON without throwing'
    );

    // Deterministic repeatability test (two identical runs -> bit-for-bit identical JSON)
    const runScenario = (): string => {
      let s = createCrossDlcSynergyState({
        seed: 424242,
        day: 15,
        resources: { silver: 900, honor: 5, steel: 200, component: 20, empShells: 5, bioferrite: 30 },
      });
      s = registerCourtSchismCrisis(s, {
        nobles: [
          {
            colonistId: COL_ID_32_SCHEMER,
            colonistName: 'Lord Vane',
            royaltyRank: 'praetor',
            isSchemer: true,
            ideologyCertaintyPct: 30,
            royalDiscontentMoodDelta: -7,
          },
        ],
      }).state;
      s = resolveCourtSchismCrisis(s, {
        resolution: 'honor_duel',
        championId: COL_ID_32_CHAMPION,
        championName: 'Sir Gareth',
        championCombatPower: 140,
      }).state;
      s = performPsychicWardConsecration(s, {
        hasMoralGuide: true,
        moralGuideId: COL_ID_32_GUIDE,
        moralGuideName: 'Sister Elena',
        enshrinedRelicCount: 2,
      }).state;
      s = summonMechanoidBoss(s, { bossId: 'diabolus_boss', hasCommsConsole: true }).state;
      s = strikeBossWithEmp(s, { deliveryMode: 'emp_shell' }).state;
      s = deployBossTacticalPsycast(s, {
        psycastId: 'waterskip',
        casterId: COL_ID_32_PSYCASTER,
        psylinkLevel: 4,
        casterPsyfocus: 75,
        casterNeuralHeat: 0,
        casterMaxNeuralHeat: 80,
      }).state;
      s = engageMechanoidBossAssault(s, {
        colonists: eliteSquad.slice(0, 3),
        friendlyMechs: [{ mechId: 'mech-tunneler-det', mechType: 'tunneler' }],
        rounds: 3,
      }).state;
      s = stepCrossDlcSynergyDaily(s, { days: 2 }).state;
      return serializeCrossDlcSynergyForSave(s);
    };
    const detRunA = runScenario();
    const detRunB = runScenario();
    check(detRunA === detRunB, 'Full cross-DLC scenario is 100% bit-for-bit deterministic across identical seeds');

    // ========================================================================
    // 5B. Granular Matrix, Edge-Case & Anti-Exploit Coverage (>= 120 total)
    // ========================================================================
    // 5B.1 Per-tier Quality & Power Armor independent checks
    for (const qTier of GEAR_QUALITY_TIERS) {
      const ev = evaluateColonistCrossDlcCombatSynergy({
        weaponQuality: qTier,
        armorQuality: qTier,
        powerArmorTier: 'marine',
        royaltyRank: 'acolyte',
      });
      check(
        ev.damageMult >= COMBAT_DAMAGE_MULT_MIN &&
          ev.damageMult <= COMBAT_DAMAGE_MULT_MAX &&
          ev.armorPenBonus >= COMBAT_AP_BONUS_MIN &&
          ev.armorPenBonus <= COMBAT_AP_BONUS_MAX,
        `Quality tier ${qTier} stays strictly within bounded damageMult and armorPenBonus`
      );
    }

    for (const aTier of POWER_ARMOR_TIERS) {
      const ev = evaluateColonistCrossDlcCombatSynergy({
        gearQuality: 'excellent',
        powerArmorTier: aTier,
      });
      check(
        ev.sharpArmorBonus >= 0 &&
          ev.sharpArmorBonus <= COMBAT_SHARP_ARMOR_BONUS_MAX &&
          ev.bluntArmorBonus >= 0 &&
          ev.bluntArmorBonus <= COMBAT_BLUNT_ARMOR_BONUS_MAX &&
          ev.heatArmorBonus >= 0 &&
          ev.heatArmorBonus <= COMBAT_HEAT_ARMOR_BONUS_MAX,
        `Power armor tier ${aTier} produces valid bounded sharp/blunt/heat armor bonuses`
      );
    }

    // Bionic alias normalization & deduplication
    const aliasEval = evaluateColonistCrossDlcCombatSynergy({
      bionics: ['bionic_eyes', 'bionic_eye', 'bionic_spine', 'archotech_spine'],
      powerArmorTier: 'cataphract',
    });
    check(
      aliasEval.normalizedBionics.length === 2 &&
        aliasEval.normalizedBionics.includes('bionic_eye') &&
        aliasEval.normalizedBionics.includes('archotech_spine'),
      'Bionic normalization deduplicates aliases (bionic_eyes -> bionic_eye, bionic_spine -> archotech_spine)'
    );

    // Role sensitivity: strong_melee matters more for melee than ranged; great_shooting boosts ranged
    const strongRanged = evaluateColonistCrossDlcCombatSynergy({
      combatRole: 'ranged',
      genes: ['strong_melee'],
    });
    const strongMelee = evaluateColonistCrossDlcCombatSynergy({
      combatRole: 'melee',
      genes: ['strong_melee'],
    });
    const greatShooter = evaluateColonistCrossDlcCombatSynergy({
      combatRole: 'ranged',
      genes: ['great_shooting'],
    });
    check(
      strongMelee.damageMult > strongRanged.damageMult &&
        strongMelee.armorPenBonus > strongRanged.armorPenBonus,
      'Strong Melee gene contributes stronger damage & AP bonus to melee role than ranged role'
    );
    check(
      greatShooter.rangedAccuracyMult > baseline.rangedAccuracyMult &&
        greatShooter.damageMult > baseline.damageMult,
      'Great Shooting gene elevates ranged accuracy and damage'
    );

    // Separate weapon vs armor quality handling
    const splitQual = evaluateColonistCrossDlcCombatSynergy({
      weaponQuality: 'legendary',
      armorQuality: 'awful',
      powerArmorTier: 'marine',
    });
    const mirroredQual = evaluateColonistCrossDlcCombatSynergy({
      weaponQuality: 'awful',
      armorQuality: 'legendary',
      powerArmorTier: 'marine',
    });
    check(
      splitQual.damageMult > mirroredQual.damageMult &&
        mirroredQual.sharpArmorBonus > splitQual.sharpArmorBonus,
      'Independent weaponQuality and armorQuality separately govern offense vs armor defense'
    );

    // 5B.2 Per-rank Imperial Royalty Court Steward Reach & Throne Diplomacy Leverage matrix
    const expectedStewardReach: Record<(typeof ROYALTY_RANK_IDS)[number], number> = {
      none: 0,
      yeoman: 1,
      acolyte: 1,
      knight: 2,
      praetor: 2,
      baron: 3,
      count: 3,
    };
    const expectedDiplomacyBase: Record<(typeof ROYALTY_RANK_IDS)[number], number> = {
      none: 0,
      yeoman: 4,
      acolyte: 6,
      knight: 8,
      praetor: 10,
      baron: 12,
      count: 14,
    };
    for (const rank of ROYALTY_RANK_IDS) {
      const ev = evaluateCourtRoyaltyIdeologySynergy({
        highestRoyaltyRank: rank,
        enshrinedRelicCount: 0,
        throneRoomSatisfied: true,
      });
      check(
        ev.stewardMandateReachBonus === expectedStewardReach[rank] &&
          ev.throneDiplomacyLeverage === expectedDiplomacyBase[rank],
        `Rank ${rank} yields exact Steward reach +${expectedStewardReach[rank]} and Throne leverage +${expectedDiplomacyBase[rank]}`
      );
    }

    // Sacred Relic majesty curve 0..4 relics (0%, 4%, 8%, 12%, capped 12%)
    const expectedRelicPct = [0, 4, 8, 12, 12];
    for (let rc = 0; rc <= 4; rc += 1) {
      const ev = evaluateCourtRoyaltyIdeologySynergy({
        highestRoyaltyRank: 'knight',
        enshrinedRelicCount: rc,
      });
      check(
        ev.sacredRelicMajestyBonusPct === expectedRelicPct[rc],
        `${rc} enshrined relic(s) yields exact +${expectedRelicPct[rc]}% Throne Majesty`
      );
    }

    // Daily schism coup escalation & edict calm decay + resolving when no schism active
    const noCrisisRes = resolveCourtSchismCrisis(createCrossDlcSynergyState({ resources: { silver: 500, honor: 5 } }), {
      resolution: 'throne_edict',
    });
    check(!noCrisisRes.result.ok && noCrisisRes.result.rolledBack, 'resolveCourtSchismCrisis fails atomically when no crisis is active');

    const schismStep1 = stepCrossDlcSynergyDaily(fundedSchism, { days: 2 });
    check(
      schismStep1.state.activeSchism !== null &&
        schismStep1.state.activeSchism.daysUnresolved === 2 &&
        schismStep1.state.activeSchism.coupProgressPct > fundedSchism.activeSchism!.coupProgressPct,
      'Unresolved court schism escalates coupProgressPct and daysUnresolved daily'
    );

    const edictDecay = stepCrossDlcSynergyDaily(paidEdict.state, { days: 2 });
    check(
      edictDecay.state.courtEdictCalmDaysRemaining === 2,
      'Imperial Throne Edict calm days decay cleanly each day (4 -> 2 after 2 days)'
    );

    // 5B.3 3-Band Armor Mitigation, EMP Delivery Modes, Adaptation Expiry, Entropy Overload & Salvage Rollback
    const armorOutcomes = new Set<string>();
    for (let step = 1; step <= 40; step += 1) {
      const m = resolveBossArmorMitigation(50, 0.80, 0.10, 6701, step, 'armor-band');
      armorOutcomes.add(m.outcome);
    }
    check(
      armorOutcomes.has('deflected') &&
        armorOutcomes.has('halved') &&
        armorOutcomes.has('penetrated'),
      'resolveBossArmorMitigation deterministically produces all 3 RimWorld bands (deflected, halved, penetrated)'
    );

    // EMP adaptation expiry allows re-stun after adaptation window passes + EMP grenade & broke rollback
    let empCycleState = summonMechanoidBoss(
      createCrossDlcSynergyState({
        seed: 6711,
        day: 10,
        resources: { steel: 60, component: 10, silver: 300, empShells: 1 },
      }),
      { bossId: 'diabolus_boss', hasCommsConsole: true }
    ).state;
    const empFirst = strikeBossWithEmp(empCycleState, { deliveryMode: 'emp_grenade' });
    empCycleState = empFirst.state;
    check(
      empFirst.result.ok &&
        empFirst.result.bossStunned &&
        empFirst.result.componentSpent === 1 &&
        empFirst.result.silverSpent === 20,
      'EMP Grenade Pack deducts 1 component + 20 silver and stuns non-adapted boss'
    );
    // Advance 4 days past Diabolus 3.5-day EMP adaptation window -> can stun again!
    empCycleState = stepCrossDlcSynergyDaily(empCycleState, { days: 4 }).state;
    const empAfterExpiry = strikeBossWithEmp(empCycleState, { deliveryMode: 'emp_shell' });
    empCycleState = empAfterExpiry.state;
    check(
      empAfterExpiry.result.ok &&
        empAfterExpiry.result.bossStunned &&
        !empAfterExpiry.result.bossResistedByAdaptation &&
        empCycleState.activeBoss!.empStunCount === 2,
      'Once EMP Adaptation window expires after 4 days, a fresh EMP strike stuns the boss again'
    );

    const empBrokeState = summonMechanoidBoss(
      createCrossDlcSynergyState({ seed: 6712, day: 10, resources: { steel: 25, component: 2, silver: 0, empShells: 0 } }),
      { bossId: 'diabolus_boss', hasCommsConsole: true }
    ).state;
    const empBrokeRes = strikeBossWithEmp(empBrokeState, { deliveryMode: 'emp_shell' });
    check(
      !empBrokeRes.result.ok && empBrokeRes.result.rolledBack,
      'EMP strike rolls back atomically on insufficient EMP shells or silver'
    );

    // Psycast allowEntropyOverload=true succeeds while flagging entropyOverloaded=true
    const overloadCast = deployBossTacticalPsycast(empCycleState, {
      psycastId: 'waterskip',
      casterId: COL_ID_32_PSYCASTER,
      casterName: 'Adept Lyra',
      psylinkLevel: 4,
      casterPsyfocus: 60,
      casterNeuralHeat: 55,
      casterMaxNeuralHeat: 60,
      allowEntropyOverload: true,
    });
    check(
      overloadCast.result.ok &&
        overloadCast.result.entropyOverloaded &&
        overloadCast.result.casterNeuralHeatAfter > 60,
      'Psycast with allowEntropyOverload=true casts while honestly flagging Psychic Heatstroke overload'
    );

    const psyNoBoss = deployBossTacticalPsycast(createCrossDlcSynergyState(), {
      psycastId: 'stun',
      casterId: COL_ID_32_PSYCASTER,
      psylinkLevel: 3,
      casterPsyfocus: 80,
      casterNeuralHeat: 0,
      casterMaxNeuralHeat: 80,
    });
    check(!psyNoBoss.result.ok && psyNoBoss.result.rolledBack, 'Psycast fails cleanly when no boss is active');

    // EMP-stunned Apocriton pauses its 1-time escort resurrection during the stunned round
    let empApoState = summonMechanoidBoss(
      createCrossDlcSynergyState({
        seed: 6713,
        day: 25,
        resources: { steel: 80, component: 8, silver: 300, empShells: 3 },
        chips: { signal_chip: 1, powerfocus_chip: 1 },
      }),
      { bossId: 'apocriton_boss', hasXenoLab: true }
    ).state;
    empApoState = strikeBossWithEmp(empApoState, { deliveryMode: 'emp_shell' }).state;
    for (const e of empApoState.activeBoss!.escorts) {
      if (e.unitType === 'scyther') e.hp = 8;
    }
    const stunnedApoRound = engageMechanoidBossAssault(empApoState, {
      colonists: eliteSquad.slice(0, 2),
      rounds: 1,
    });
    check(
      stunnedApoRound.result.escortsDefeatedCount >= 1 &&
        stunnedApoRound.result.escortsResurrectedByApocriton === 0 &&
        stunnedApoRound.state.activeBoss?.resurrectionChargesRemaining === 1,
      'EMP-stunned Apocriton cannot fire escort resurrection while stunned (preserves charge for next active turn)'
    );

    // Broke silver salvage rollback on existing wreckage
    const brokeWreckState = createCrossDlcSynergyState({ seed: 1, day: 20, resources: { silver: 10 } });
    brokeWreckState.bossWreckages.push({
      id: 'bwk-broke-test',
      bossId: 'apocriton_boss',
      defeatedDay: 19,
      integrityPct: 85,
      salvaged: false,
    });
    const brokeWreckRes = salvageBossWreckage(brokeWreckState, { wreckageId: 'bwk-broke-test' });
    check(
      !brokeWreckRes.result.ok &&
        brokeWreckRes.result.rolledBack &&
        brokeWreckRes.state.resources.silver === 10 &&
        !brokeWreckRes.state.bossWreckages[0]!.salvaged,
      'Wreckage salvage rolls back atomically when silver cannot cover machining tooling fee'
    );

    // 5B.4 Void Monolith Lv1/2/3 x Harvesters matrix, collectivist/void_worship/neutral memes, post-cooldown re-consecration
    for (let ml = 1; ml <= 3; ml += 1) {
      for (let h = 0; h <= 3; h += 1) {
        const vr = evaluateVoidPsychicResonance({
          monolithLevel: ml,
          bioferriteHarvesters: h,
          activeMemes: ['collectivist'],
        });
        check(
          vr.psyfocusRegenBonusPct >= 10 &&
            vr.psyfocusRegenBonusPct <= 25 &&
            vr.darkResearchSpeedBonusPct >= 12 &&
            vr.darkResearchSpeedBonusPct <= 30 &&
            vr.neuralHeatStrainPct >= 6 &&
            vr.neuralHeatStrainPct <= 15 &&
            vr.faithTensionMoodDelta <= -3 &&
            vr.faithTensionMoodDelta >= -8,
          `Monolith Lv${ml} + ${h} harvesters (collectivist) strictly stays in exact bonus/strain/dread bounds`
        );
      }
    }

    const voidWorshipEval = evaluateVoidPsychicResonance({
      monolithLevel: 2,
      bioferriteHarvesters: 1,
      activeMemes: ['void_worship'],
    });
    const neutralMemeEval = evaluateVoidPsychicResonance({
      monolithLevel: 2,
      bioferriteHarvesters: 1,
      activeMemes: ['tunneler', 'tree_connection'],
    });
    check(
      voidWorshipEval.faithTensionMoodDelta >= 3 &&
        voidWorshipEval.faithTensionMoodDelta <= 6 &&
        voidWorshipEval.faithTensionKind === 'eldritch_fascination',
      'Void Worship meme gains +3..+6 Eldritch Fascination from active Monolith'
    );
    check(
      neutralMemeEval.faithTensionMoodDelta === 0 && neutralMemeEval.faithTensionKind === 'none',
      'Neutral memes (Tunneler / Tree Connection) experience 0 faith tension mood swing'
    );

    // After 4-day ward expires & cooldown reaches 0, re-consecration succeeds cleanly
    const reWard = performPsychicWardConsecration(day4Ward.state, {
      hasMoralGuide: true,
      moralGuideId: COL_ID_32_GUIDE,
      moralGuideName: 'Sister Elena',
      enshrinedRelicCount: 1,
    });
    check(
      reWard.result.ok &&
        reWard.state.voidWard.activeDaysRemaining === 4 &&
        reWard.state.counters.wardsConsecrated === 2,
      'Psychic Ward Consecration can be legitimately renewed once the 4-day cooldown finishes'
    );

    // 5B.5 Digest telemetry & ID sanitization precision checks
    check(digest.day === fullState.day, 'Digest reports exact current colony day');
    check(digest.headline.includes('Apocriton Psychic Dreadnought'), 'Digest headline reflects active boss');
    check(digest.alerts.length >= 3, 'Digest alerts surface active boss, Psychic Hate, and active court schism');
    check(digest.chronicleLines.length >= 3, 'Digest exposes recent plain-English chronicle lines');
    check(
      sanitizeId(COL_ID_32_SCHEMER, 'fallback') === COL_ID_32_SCHEMER &&
        sanitizeId(COL_ID_32_SCHEMER + 'EXTRA_OVERFLOW', 'fallback').length === CROSS_DLC_MAX_ID_LENGTH,
      'sanitizeId preserves full 32-char IDs and caps overflow safely at 32 chars'
    );

    // ========================================================================
    // 6. Plain-English Audit (0 raw snake_case leaks) & Static Purity Audit
    // ========================================================================
    for (const q of GEAR_QUALITY_TIERS) {
      collectedUserFacingStrings.push(GEAR_QUALITY_CATALOG[q].label);
    }
    for (const p of POWER_ARMOR_TIERS) {
      collectedUserFacingStrings.push(POWER_ARMOR_CATALOG[p].label, POWER_ARMOR_CATALOG[p].description);
    }
    for (const g of BIOTECH_COMBAT_GENES) {
      collectedUserFacingStrings.push(BIOTECH_COMBAT_GENE_CATALOG[g].label, BIOTECH_COMBAT_GENE_CATALOG[g].description);
    }
    for (const b of BIONIC_ORGAN_IDS) {
      collectedUserFacingStrings.push(BIONIC_ORGAN_CATALOG[b].label, BIONIC_ORGAN_CATALOG[b].description);
    }
    for (const r of ROYALTY_RANK_IDS) {
      collectedUserFacingStrings.push(ROYALTY_RANK_SYNERGY_CATALOG[r].label);
    }
    for (const sr of SCHISM_RESOLUTION_IDS) {
      collectedUserFacingStrings.push(SCHISM_RESOLUTION_CATALOG[sr].label, SCHISM_RESOLUTION_CATALOG[sr].description);
    }
    for (const bId of MECHANOID_BOSS_IDS) {
      const bSpec = MECHANOID_BOSS_CATALOG[bId];
      collectedUserFacingStrings.push(
        bSpec.label,
        bSpec.subtitle,
        bSpec.primaryAttackLabel,
        bSpec.unlockLabel,
        bSpec.description
      );
    }
    for (const eId of BOSS_ESCORT_UNIT_TYPES) {
      collectedUserFacingStrings.push(BOSS_ESCORT_UNIT_CATALOG[eId].label);
    }
    for (const cId of BOSS_CHIP_IDS) {
      collectedUserFacingStrings.push(
        BOSS_CHIP_CATALOG[cId].label,
        BOSS_CHIP_CATALOG[cId].unlocksLabel,
        BOSS_CHIP_CATALOG[cId].description
      );
    }
    for (const mId of BOSS_EMP_DELIVERY_MODES) {
      collectedUserFacingStrings.push(
        BOSS_EMP_DELIVERY_CATALOG[mId].label,
        BOSS_EMP_DELIVERY_CATALOG[mId].description
      );
    }
    for (const pId of BOSS_TACTICAL_PSYCAST_IDS) {
      collectedUserFacingStrings.push(
        BOSS_TACTICAL_PSYCAST_CATALOG[pId].label,
        BOSS_TACTICAL_PSYCAST_CATALOG[pId].description
      );
    }
    for (const fSpec of Object.values(FRIENDLY_COMBAT_MECH_CATALOG)) {
      collectedUserFacingStrings.push(fSpec.label);
    }

    const snakeLeaks = collectedUserFacingStrings.filter((str) => SNAKE_CASE_REGEX.test(str));
    check(
      snakeLeaks.length === 0,
      `0 raw snake_case leaks allowed in user-facing labels/messages/digests (leaked: ${snakeLeaks.slice(0, 4).join(' | ')})`
    );

    const sanitizedDemo = sanitizePlainEnglishLabel('nano_structuring_chip_apocriton_boss', 'Fallback');
    check(
      sanitizedDemo === 'Nano Structuring Chip Apocriton Boss' && !SNAKE_CASE_REGEX.test(sanitizedDemo),
      `sanitizePlainEnglishLabel cleanly converts snake_case to plain English (got "${sanitizedDemo}")`
    );

    // Static purity audit on source module
    const srcPath = path.resolve(process.cwd(), 'src/game/systems/rimworldCrossDlcSynergy.ts');
    const srcText = fs.readFileSync(srcPath, 'utf8');
    const forbiddenRng = ['Math', 'random'].join('.');
    const forbiddenBridge = ['liveRuntime', 'Bridge'].join('');
    check(!srcText.includes(forbiddenRng), 'Static audit: 0 Math.random() in rimworldCrossDlcSynergy.ts');
    check(!srcText.includes(forbiddenBridge), 'Static audit: 0 liveRuntimeBridge imports in standalone core');
    check(
      !srcText.includes("from 'react'") && !srcText.includes('from "react"'),
      'Static audit: 0 React/UI imports in standalone core'
    );
  } finally {
    Math.random = originalRandom;
  }

  const passed = failures.length === 0;
  const summary = passed
    ? `${assertions} assertions passed (4 cross-DLC synergy pillars, 7-tier quality x 5-tier armor x 4 bionics x 4 genes x Royalty composure, Court x Royalty x Ideology schism + 3 paid resolutions, 3 unnerfed mech bosses Diabolus/Warqueen/Apocriton + EMP adaptation + Waterskip/Stun/Skip/Berserk + chip unlocks + zero-arbitrage salvage, Void Monolith resonance + 4d Psychic Ward, rich save ${richBytesObserved}B/stress ${stressRichBytes}B <= 2500B, compact wire ${compactBytesObserved}B/stress ${stressCompactBytes}B <= 850B, 32-char IDs, 0 Math.random, 0 raw snake_case)`
    : `${failures.length}/${assertions} assertions failed: ${failures.slice(0, 6).join(' | ')}`;

  return { passed, assertions, summary };
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1] && process.argv[1].includes('wave67CrossDlcSynergyCore'));

if (isDirectRun) {
  const res = runWave67CrossDlcSynergyCoreTests();
  console.log(`${res.passed ? 'PASS' : 'FAIL'} [wave67CrossDlcSynergyCore]: ${res.summary}`);
  if (!res.passed) {
    process.exit(1);
  }
}
