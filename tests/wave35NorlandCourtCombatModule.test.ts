import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  COMPANION_LONGING_STRESS_DAY,
  INJURY_TICKET_ORDER,
  NORLAND_STATE_MAX_BYTES,
  SCHEMER_BRIBE_SILVER_COST,
  SHADOW_OP_COSTS,
  STEWARD_EFFICIENCY_BONUS,
  STEWARD_MAX_BUILDINGS,
  SWORD_DEFENDER_PARRY_BONUS_PCT,
  advanceColonyExperiment,
  buildCombatInjuryTicketBag,
  buyOffSchemer,
  createInitialNorlandCourtCombatState,
  deserializeNorlandCourtCombatState,
  destroyKnowledgeBookCopy,
  drawCombatInjuryTicket,
  evaluateCombatMoraleRout,
  evaluateStewardMandate,
  exposeSchemerPlot,
  fundColonyExperiment,
  getInnovationEpochForDay,
  hasOperationalDoctrineAccess,
  isDoctrineLost,
  issueStewardMandate,
  launchShadowOperation,
  onScholarDeathCheckKnowledgeLoss,
  proposeCreativeColonyExperiment,
  renewStewardMandate,
  serializeNorlandCourtCombatState,
  stepNobleCourtIntrigue,
  studyKnowledgeBook,
  transcribeKnowledgeBook,
  type InjuryTicketKind,
  type KnowledgeBook,
  type MeleeRoleWeapon,
  type NoblePsycheState,
  type ShadowOpKind,
} from '../src/game/systems/norlandCourtCombat';

export async function runWave35NorlandCourtCombatModuleTests(): Promise<{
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
  // 1. Norland Tactical Injury-Ticket Bag Combat (All 4 Melee Weapon Roles)
  // ==========================================================================
  {
    const weapons: MeleeRoleWeapon[] = ['spear', 'mace', 'battle_axe', 'sword'];

    // Every weapon / armor / shield bag must sum cleanly to 100 tickets.
    for (const w of weapons) {
      for (const armor of [0, 15, 24, 25, 60]) {
        for (const hasShield of [false, true]) {
          const bag = buildCombatInjuryTicketBag(w, armor, hasShield);
          const total = INJURY_TICKET_ORDER.reduce((sum, kind) => sum + bag[kind], 0);
          check(total === 100, `Ticket bag sum === 100 for ${w} armor=${armor} shield=${hasShield} (got ${total})`);
        }
      }
    }

    // Deterministic reproducibility: identical seeds yield bit-identical ticket draws.
    const drawA = drawCombatInjuryTicket('spear', 10, false, 35001);
    const drawB = drawCombatInjuryTicket('spear', 10, false, 35001);
    check(
      JSON.stringify(drawA) === JSON.stringify(drawB),
      'drawCombatInjuryTicket is strictly deterministic for identical inputs'
    );

    // Helper to tally Monte Carlo draws across 400 deterministic seeds.
    const sampleDraws = (
      weapon: MeleeRoleWeapon,
      armorPct: number,
      hasShield: boolean,
      count = 400,
      defenderWeapon?: MeleeRoleWeapon
    ) => {
      const counts: Record<InjuryTicketKind, number> = {
        bleed: 0,
        fracture_bone: 0,
        armor_shatter: 0,
        shield_parry: 0,
        concussion_stun: 0,
        graze: 0,
      };
      let captiveKnockouts = 0;
      let totalArmorShred = 0;
      let fragileCount = 0;
      let totalWear = 0;

      for (let i = 0; i < count; i++) {
        const res = drawCombatInjuryTicket(
          weapon,
          armorPct,
          hasShield,
          70000 + i * 17,
          defenderWeapon ? { defenderWeapon } : undefined
        );
        counts[res.ticket]++;
        if (res.captiveKnockout) captiveKnockouts++;
        totalArmorShred += res.armorShredPct;
        if (res.fragile) fragileCount++;
        totalWear += res.weaponDurabilityWear;
      }

      return { counts, captiveKnockouts, totalArmorShred, fragileCount, totalWear };
    };

    // Spear: high bleed lethality vs unarmored (< 25%), drops sharply vs armored, fragile=true, higher wear.
    const spearUnarmored = sampleDraws('spear', 10, false);
    const spearArmored = sampleDraws('spear', 55, false);
    const maceSample = sampleDraws('mace', 45, false);
    const axeArmored = sampleDraws('battle_axe', 60, false);
    const swordNoShield = sampleDraws('sword', 35, false);
    const swordWithShield = sampleDraws('sword', 35, true);
    const spearArmoredNoShieldBag = buildCombatInjuryTicketBag('spear', 35, false);
    const spearArmoredShieldBag = buildCombatInjuryTicketBag('spear', 35, true);
    const swordArmoredNoShieldBag = buildCombatInjuryTicketBag('sword', 35, false);
    const swordArmoredShieldBag = buildCombatInjuryTicketBag('sword', 35, true);

    check(
      spearUnarmored.counts.bleed >= 190,
      `Spear vs unarmored delivers high bleed lethality (got ${spearUnarmored.counts.bleed}/400)`
    );
    check(
      spearUnarmored.counts.bleed > spearArmored.counts.bleed * 1.6,
      `Spear bleed vs unarmored (${spearUnarmored.counts.bleed}) markedly exceeds vs armored (${spearArmored.counts.bleed})`
    );
    check(
      spearUnarmored.fragileCount === 400,
      'Spear marks fragile=true on every combat ticket draw'
    );
    check(
      spearUnarmored.totalWear > maceSample.totalWear,
      `Spear weapon durability wear (${spearUnarmored.totalWear}) exceeds mace (${maceSample.totalWear})`
    );

    // Mace: heavy concussion_stun tickets & alive captive knockout capability even through armor.
    check(
      maceSample.counts.concussion_stun >= 130,
      `Mace produces heavy concussion_stun tickets through armor (got ${maceSample.counts.concussion_stun}/400)`
    );
    check(
      maceSample.captiveKnockouts === maceSample.counts.concussion_stun && maceSample.captiveKnockouts >= 130,
      'Mace concussion_stun tickets flag captiveKnockout=true for live detention'
    );
    check(
      maceSample.counts.concussion_stun > spearArmored.counts.concussion_stun * 3,
      'Mace concussion_stun dominates non-blunt weapons'
    );

    // Battle Axe: heavy armor_shatter tickets cleanly shredding armor durability.
    check(
      axeArmored.counts.armor_shatter >= 160,
      `Battle Axe produces heavy armor_shatter tickets vs armor (got ${axeArmored.counts.armor_shatter}/400)`
    );
    check(
      axeArmored.totalArmorShred > spearArmored.totalArmorShred * 3,
      `Battle Axe shreds vastly more armor durability (${axeArmored.totalArmorShred}) than Spear (${spearArmored.totalArmorShred})`
    );

    // Sword: grants exact +22% shield_parry defensive deflection tickets (both with and without shield, and as defender weapon).
    check(
      swordArmoredNoShieldBag.shield_parry - spearArmoredNoShieldBag.shield_parry ===
        SWORD_DEFENDER_PARRY_BONUS_PCT,
      `Sword adds exact +22% shield_parry tickets without shield (${swordArmoredNoShieldBag.shield_parry} vs ${spearArmoredNoShieldBag.shield_parry})`
    );
    check(
      swordArmoredShieldBag.shield_parry - spearArmoredShieldBag.shield_parry ===
        SWORD_DEFENDER_PARRY_BONUS_PCT,
      `Sword adds exact +22% shield_parry tickets with shield (${swordArmoredShieldBag.shield_parry} vs ${spearArmoredShieldBag.shield_parry})`
    );
    check(
      swordNoShield.counts.shield_parry >= 95 && swordWithShield.counts.shield_parry >= 145,
      `Sword Monte Carlo shield_parry deflection rates elevated (no-shield=${swordNoShield.counts.shield_parry}, shield=${swordWithShield.counts.shield_parry})`
    );

    const swordSingleDraw = drawCombatInjuryTicket('sword', 30, true, 1234);
    check(
      swordSingleDraw.defenderParryBonusPct === 22,
      'Sword draw reports defenderParryBonusPct === 22'
    );

    const axeVsSwordDefenderBag = buildCombatInjuryTicketBag('battle_axe', 40, false, {
      defenderWeapon: 'sword',
    });
    const axeVsNoSwordBag = buildCombatInjuryTicketBag('battle_axe', 40, false);
    check(
      axeVsSwordDefenderBag.shield_parry - axeVsNoSwordBag.shield_parry === 22,
      'Defender wielding a sword against an axe also gains +22% shield_parry deflection tickets'
    );
  }

  // ==========================================================================
  // 2. Pain > Math.max(20, moodScore) & Commander-Death Morale Routing
  // ==========================================================================
  {
    // Boundary: painLevel === 20 with low mood 10 -> threshold is 20 -> NOT routed (strictly >).
    const lowMoodEdgeHold = evaluateCombatMoraleRout(20, 10, true);
    check(
      !lowMoodEdgeHold.routed && lowMoodEdgeHold.painThreshold === 20 && lowMoodEdgeHold.reason === 'holding_line',
      'pain=20, mood=10, commander alive holds line at floor threshold 20'
    );

    // Pain 21 > Math.max(20, 10) -> panics and routs.
    const lowMoodRout = evaluateCombatMoraleRout(21, 10, true);
    check(
      lowMoodRout.routed && lowMoodRout.panicked && lowMoodRout.reason === 'pain_exceeded_mood',
      'pain=21, mood=10, commander alive panics and routs'
    );

    // High mood 64: holds at pain 64, routs at pain 65.
    const highMoodHold = evaluateCombatMoraleRout(64, 64, true);
    const highMoodRout = evaluateCombatMoraleRout(65, 64, true);
    check(!highMoodHold.routed, 'pain=64, mood=64, commander alive holds line');
    check(
      highMoodRout.routed && highMoodRout.reason === 'pain_exceeded_mood',
      'pain=65, mood=64, commander alive routs'
    );

    // Commander fallen: holds at pain 14 even with high mood, panics at pain 15!
    const cmdDeadHold = evaluateCombatMoraleRout(14, 85, false);
    const cmdDeadRout = evaluateCombatMoraleRout(15, 85, false);
    check(!cmdDeadHold.routed, 'Commander fallen with pain=14 still holds line');
    check(
      cmdDeadRout.routed && cmdDeadRout.panicked && cmdDeadRout.reason === 'commander_fallen_panic',
      'Commander fallen with pain=15 panics and routs despite high mood 85'
    );

    // Both conditions simultaneously.
    const bothRout = evaluateCombatMoraleRout(70, 45, false);
    check(
      bothRout.routed && bothRout.reason === 'both_pain_and_commander_loss',
      'Simultaneous high pain and commander death reports both_pain_and_commander_loss'
    );
  }

  // ==========================================================================
  // 3. Noble Stewards (3-Day Mandates, 7-10 Buildings, +18%, Expiry & Renewal)
  // ==========================================================================
  {
    const mandate7 = issueStewardMandate('steward-elena', 7, 10);
    check(
      mandate7.issuedDay === 10 && mandate7.expiresDay === 13 && mandate7.assignedBuildingCount === 7,
      '7-building mandate issued on Day 10 expires on Day 13'
    );

    const mandateClamped = issueStewardMandate('steward-marcus', 14, 10);
    check(
      mandateClamped.assignedBuildingCount === STEWARD_MAX_BUILDINGS,
      'Steward assignedBuildingCount strictly clamped to max 10 buildings'
    );

    const day10Eval = evaluateStewardMandate(mandate7, 10);
    const day13Eval = evaluateStewardMandate(mandate7, 13);
    const day14Eval = evaluateStewardMandate(mandate7, 14);

    check(
      day10Eval.active &&
        day10Eval.efficiencyBonus === STEWARD_EFFICIENCY_BONUS &&
        day10Eval.efficiencyMultiplier === 1.18 &&
        day10Eval.daysRemaining === 3,
      'Mandate active on Day 10 grants +18% efficiency (1.18x)'
    );
    check(
      day13Eval.active &&
        day13Eval.efficiencyBonus === 0.18 &&
        day13Eval.daysRemaining === 0 &&
        !day13Eval.expired,
      'Mandate remains active through Day 13 (currentDay <= expiresDay)'
    );
    check(
      !day14Eval.active &&
        day14Eval.expired &&
        day14Eval.needsRenewal &&
        day14Eval.efficiencyBonus === 0 &&
        day14Eval.efficiencyMultiplier === 1,
      'Mandate expires on Day 14 (currentDay > expiresDay) with 0% efficiency until renewed'
    );

    const renewed = renewStewardMandate(mandate7, 14, 10);
    const day14RenewedEval = evaluateStewardMandate(renewed, 14);
    const day17RenewedEval = evaluateStewardMandate(renewed, 17);
    const day18RenewedEval = evaluateStewardMandate(renewed, 18);
    check(
      renewed.assignedBuildingCount === 10 &&
        day14RenewedEval.active &&
        day14RenewedEval.efficiencyBonus === 0.18 &&
        day17RenewedEval.active &&
        day18RenewedEval.expired,
      'Renewing mandate on Day 14 for 10 buildings restores +18% efficiency through Day 17, expiring Day 18'
    );
  }

  // ==========================================================================
  // 4. Noble Court Intrigue: Schemers, Personal Silver Bribes, Coups & Longing
  // ==========================================================================
  {
    // Case A: Broke schemer (< 40 personalSilver) turns schemer but CANNOT bribe for free!
    const brokeNobles: NoblePsycheState[] = [
      {
        nobleId: 'noble-broke',
        name: 'Lord Cassian',
        loyalty: 22,
        ambition: 72,
        jealousy: 50,
        companionLongingDays: 2,
        personalSilver: 35,
        isSchemer: false,
      },
      {
        nobleId: 'noble-loyal',
        name: 'Lady Lyra',
        loyalty: 78,
        ambition: 80,
        jealousy: 15,
        companionLongingDays: 4,
        personalSilver: 200,
        isSchemer: false,
        hasPartner: false,
      },
      {
        nobleId: 'noble-partnered',
        name: 'Lord Darian',
        loyalty: 62,
        ambition: 45,
        jealousy: 10,
        companionLongingDays: 6,
        personalSilver: 90,
        isSchemer: false,
        hasPartner: true,
      },
    ];

    const step1 = stepNobleCourtIntrigue(brokeNobles, 12, 9101);
    check(
      brokeNobles[0].isSchemer === true && step1.newSchemerIds.includes('noble-broke'),
      'Low loyalty (<35) + high ambition (>=55) noble turns isSchemer=true'
    );
    check(
      step1.bribes.length === 0 && brokeNobles[0].personalSilver === 35 && (brokeNobles[0].coupPlotProgress ?? 0) === 0,
      'Schemer with < 40 personalSilver executes zero bribes (no freebies)'
    );
    check(
      brokeNobles[1].isSchemer === false,
      'High-loyalty ambitious noble remains loyal (isSchemer=false)'
    );
    check(
      brokeNobles[1].companionLongingDays === COMPANION_LONGING_STRESS_DAY &&
        step1.longingAlerts.length === 1 &&
        step1.longingAlerts[0].nobleId === 'noble-loyal' &&
        (brokeNobles[1].longingStress ?? 0) > 0,
      'Solitary noble reaching companionLongingDays >= 5 registers tasteful companion longing stress'
    );
    check(
      brokeNobles[2].companionLongingDays === 0 && (brokeNobles[2].longingStress ?? 0) === 0,
      'Partnered noble clears companion longing days and stress'
    );

    // Case B: Wealthy schemer spends real personalSilver (>= 40) across days until staging a leadership challenge!
    const wealthyCourt: NoblePsycheState[] = [
      {
        nobleId: 'noble-valerius',
        name: 'Baron Valerius',
        loyalty: 18,
        ambition: 84,
        jealousy: 75,
        companionLongingDays: 0,
        personalSilver: 200,
        isSchemer: false,
        hasPartner: true,
      },
    ];

    let totalSilverBribed = 0;
    let coupTriggered = false;
    let prevProgress = 0;
    const validTargets = new Set(['guards', 'clergy', 'rival_faction']);

    for (let day = 20; day <= 24; day++) {
      const res = stepNobleCourtIntrigue(wealthyCourt, day, 4242);
      if (res.bribes.length > 0) {
        totalSilverBribed += res.bribes[0].silverSpent;
        check(
          res.bribes[0].silverSpent === SCHEMER_BRIBE_SILVER_COST &&
            validTargets.has(res.bribes[0].target),
          `Day ${day} schemer spent exact 40 personalSilver bribing valid target (${res.bribes[0].target})`
        );
        check(
          (wealthyCourt[0].coupPlotProgress ?? 0) > prevProgress || prevProgress === 100,
          `Day ${day} coupPlotProgress escalated (${prevProgress} -> ${wealthyCourt[0].coupPlotProgress})`
        );
        prevProgress = wealthyCourt[0].coupPlotProgress ?? 0;
      }
      if (res.coupChallenges.length > 0) {
        coupTriggered = true;
        break;
      }
    }

    check(
      totalSilverBribed >= 120 && wealthyCourt[0].personalSilver === 200 - totalSilverBribed,
      `Schemer personalSilver debited truthfully (200 - ${totalSilverBribed} = ${wealthyCourt[0].personalSilver})`
    );
    check(
      coupTriggered && (wealthyCourt[0].coupPlotProgress ?? 0) === 100,
      'Escalating schemer bribes reach coupPlotProgress=100 and stage a real leadership challenge'
    );

    // Case C: Buying off and exposing schemers.
    const buyoutTarget: NoblePsycheState = {
      nobleId: 'noble-buyout',
      loyalty: 25,
      ambition: 70,
      jealousy: 40,
      companionLongingDays: 0,
      personalSilver: 80,
      isSchemer: true,
      coupPlotProgress: 55,
    };
    const treasury = { silver: 100 };
    const failedBuyout = buyOffSchemer(buyoutTarget, treasury, 150);
    check(!failedBuyout.ok && treasury.silver === 100, 'Buyoff fails cleanly when treasury lacks silver');
    const okBuyout = buyOffSchemer(buyoutTarget, treasury, 60);
    check(
      okBuyout.ok &&
        treasury.silver === 40 &&
        buyoutTarget.personalSilver === 140 &&
        buyoutTarget.loyalty >= 45 &&
        !buyoutTarget.isSchemer,
      'Buying off schemer transfers real treasury silver, raises loyalty, and disarms plot'
    );

    const exposedTarget: NoblePsycheState = {
      nobleId: 'noble-exposed',
      loyalty: 20,
      ambition: 65,
      jealousy: 30,
      companionLongingDays: 0,
      personalSilver: 120,
      isSchemer: true,
      coupPlotProgress: 70,
    };
    const expRes = exposeSchemerPlot(exposedTarget);
    check(
      expRes.exposed && expRes.previousPlotProgress === 70 && exposedTarget.coupPlotProgress === 0 && !exposedTarget.isSchemer,
      'Exposing schemer resets coupPlotProgress and ends active scheme'
    );
  }

  // ==========================================================================
  // 5. Physical Knowledge Books: Study -> Transcribe -> Mortal Knowledge Loss
  // ==========================================================================
  {
    const book: KnowledgeBook = {
      id: 'book-steel-smelting',
      doctrineId: 'crucible_metallurgy',
      title: 'Codex of Crucible Metallurgy',
      copies: 1,
      masteredByPawnIds: [],
      source: 'caravan',
    };
    const books: KnowledgeBook[] = [book];
    const resources = { wood: 30, silver: 20 };

    // Low intellect cannot master.
    const lowIntStudy = studyKnowledgeBook(book, 'pawn-novice', 2);
    check(
      !lowIntStudy.ok && lowIntStudy.reason === 'intellect_too_low' && !lowIntStudy.canMentor,
      'Low-intellect pawn cannot master Knowledge Book'
    );

    // Unmastered pawn cannot transcribe.
    const unmasteredTranscribe = transcribeKnowledgeBook(book, 'pawn-scholar-1', 20, resources);
    check(
      !unmasteredTranscribe.ok && unmasteredTranscribe.reason === 'scholar_not_master',
      'Scholar must master book before transcribing backup copy'
    );

    // Capable scholar studies and masters doctrine + gains mentoring ability.
    const studyOk = studyKnowledgeBook(book, 'pawn-scholar-1', 12);
    check(
      studyOk.ok &&
        studyOk.mastered &&
        studyOk.canMentor &&
        studyOk.doctrineId === 'crucible_metallurgy' &&
        studyOk.mentorEfficiencyBonus > 0.1 &&
        book.masteredByPawnIds.includes('pawn-scholar-1'),
      'Capable scholar studies Knowledge Book, masters doctrine, and unlocks mentorship'
    );
    check(
      hasOperationalDoctrineAccess(books, 'crucible_metallurgy') && !isDoctrineLost(books, 'crucible_metallurgy'),
      'Colony holds active operational doctrine access while master lives'
    );

    // Insufficient resources blocks transcription without modifying inventory.
    const poorPool = { wood: 10, silver: 2 };
    const poorTranscribe = transcribeKnowledgeBook(book, 'pawn-scholar-1', 20, poorPool);
    check(
      !poorTranscribe.ok && poorTranscribe.reason === 'insufficient_resources' && poorPool.wood === 10 && book.copies === 1,
      'Transcription refuses insufficient Wood/Silver with zero partial spend'
    );

    // Real Wood + Silver spend creates backup copy (copies: 1 -> 2).
    const trOk = transcribeKnowledgeBook(book, 'pawn-scholar-1', 20, resources);
    check(
      trOk.ok &&
        trOk.woodSpent === 20 &&
        trOk.silverSpent === 10 &&
        resources.wood === 10 &&
        resources.silver === 10 &&
        book.copies === 2,
      'Transcribing Knowledge Book spends real 20 Wood & 10 Silver and increases copies to 2'
    );

    // If sole master dies while backup copies > 0, knowledge is preserved on shelves (NOT lost).
    const deathWithBackup = onScholarDeathCheckKnowledgeLoss(books, 'pawn-scholar-1');
    check(
      deathWithBackup.lostDoctrines.length === 0 &&
        deathWithBackup.preservedByBackupCopies.includes('crucible_metallurgy') &&
        book.masteredByPawnIds.length === 0 &&
        !isDoctrineLost(books, 'crucible_metallurgy'),
      'Scholar death with surviving backup copies preserves doctrine on library shelves'
    );

    // Second scholar studies surviving backup volume.
    const study2 = studyKnowledgeBook(book, 'pawn-scholar-2', 10);
    check(
      study2.ok && book.masteredByPawnIds.includes('pawn-scholar-2'),
      'Second scholar successfully learns doctrine from transcribed backup volume'
    );

    // Fire destroys all physical copies (copies -> 0), then sole living master dies -> MORTAL KNOWLEDGE LOST!
    destroyKnowledgeBookCopy(book, 2);
    check(book.copies === 0, 'Destroying 2 copies drops physical copies to 0');

    const mortalLoss = onScholarDeathCheckKnowledgeLoss(books, 'pawn-scholar-2');
    check(
      mortalLoss.lostDoctrines.includes('crucible_metallurgy') &&
        mortalLoss.events.length === 1 &&
        mortalLoss.events[0].type === 'mortal_knowledge_lost' &&
        book.masteredByPawnIds.length === 0,
      'Sole master death with 0 physical copies triggers Mortal Knowledge Lost event'
    );
    check(
      !hasOperationalDoctrineAccess(books, 'crucible_metallurgy') &&
        isDoctrineLost(books, 'crucible_metallurgy'),
      'Colony genuinely loses operational access after mortal knowledge loss'
    );

    // Third scholar cannot study a lost tome with 0 copies and 0 living masters.
    const lostStudy = studyKnowledgeBook(book, 'pawn-scholar-3', 16);
    check(
      !lostStudy.ok && lostStudy.reason === 'no_copy_or_mentor',
      'Lost doctrine cannot be studied until a fresh tome is bought or stolen'
    );
  }

  // ==========================================================================
  // 6. World Map Shadow Operations (Real Silver Debit, Consequences, Zero Arb)
  // ==========================================================================
  {
    const kinds: ShadowOpKind[] = ['assassinate_ruler', 'abduct_heir', 'heist_treasury_books'];
    check(
      SHADOW_OP_COSTS.assassinate_ruler === 80 &&
        SHADOW_OP_COSTS.abduct_heir === 65 &&
        SHADOW_OP_COSTS.heist_treasury_books === 50,
      'Shadow Op real Silver costs match spec (80 / 65 / 50)'
    );

    // Zero freebies: each op refuses budget < cost and spends 0 silver.
    for (const kind of kinds) {
      const shortWallet = { silver: SHADOW_OP_COSTS[kind] - 1 };
      const denied = launchShadowOperation(kind, 'iron_compact', shortWallet, 14, 555);
      check(
        !denied.ok &&
          denied.reason === 'insufficient_silver' &&
          denied.silverSpent === 0 &&
          shortWallet.silver === SHADOW_OP_COSTS[kind] - 1,
        `${kind} rejects insufficient Silver without spending anything`
      );
    }

    // Real mutable wallet debit check.
    const wallet = { silver: 250 };
    const opA = launchShadowOperation('assassinate_ruler', 'ashen_crown', wallet, 12, 8801);
    const opB = launchShadowOperation('abduct_heir', 'ashen_crown', wallet, 12, 8802);
    const opC = launchShadowOperation('heist_treasury_books', 'ashen_crown', wallet, 12, 8803);
    check(
      opA.ok && opB.ok && opC.ok && wallet.silver === 250 - 80 - 65 - 50,
      `All 3 Shadow Ops debited real Silver from wallet (250 - 195 = ${wallet.silver})`
    );

    // Reproducibility check.
    const rep1 = launchShadowOperation('heist_treasury_books', 'vault_guild', 100, 12, 7777);
    const rep2 = launchShadowOperation('heist_treasury_books', 'vault_guild', 100, 12, 7777);
    check(JSON.stringify(rep1) === JSON.stringify(rep2), 'Shadow operations are 100% deterministic');

    // Sweep 200 seeds across all 3 ops to verify success/failure, detection/diplomacy, stolen books, and anti-arbitrage.
    let assassinateSuccess = 0;
    let assassinateDetectedPenalty = 0;
    let assassinateCleanCover = 0;
    let abductSuccess = 0;
    let heistSuccess = 0;
    let heistBooksStolen = 0;
    let heistTotalSilverLoot = 0;
    let heistDetectedPenalty = 0;

    for (let i = 0; i < 200; i++) {
      const s = 90000 + i * 31;
      const r1 = launchShadowOperation('assassinate_ruler', 'iron_barony', 200, 12, s);
      if (r1.rulerEliminated) assassinateSuccess++;
      if (r1.detected && r1.diplomacyPenalty < 0) assassinateDetectedPenalty++;
      if (!r1.detected && r1.diplomacyPenalty === 0) assassinateCleanCover++;
      check(
        r1.remainingSilver === 120 && r1.chronicleLine.length > 10,
        'assassinate_ruler debits 80 silver and writes chronicle line'
      );

      const r2 = launchShadowOperation('abduct_heir', 'iron_barony', 200, 12, s);
      if (r2.heirCaptured) abductSuccess++;

      const r3 = launchShadowOperation('heist_treasury_books', 'iron_barony', 200, 12, s);
      if (r3.succeeded) {
        heistSuccess++;
        heistTotalSilverLoot += r3.silverStolen;
        if (r3.bookStolen && r3.bookStolen.source === 'heist' && r3.bookStolen.copies === 1) {
          heistBooksStolen++;
        }
      }
      if (r3.detected && r3.diplomacyPenalty < 0) heistDetectedPenalty++;
    }

    const avgHeistSilverReturn = heistTotalSilverLoot / 200;
    check(
      assassinateSuccess > 60 && assassinateSuccess < 180,
      `assassinate_ruler shows realistic risk/reward spread (${assassinateSuccess}/200)`
    );
    check(
      assassinateDetectedPenalty > 20 && assassinateCleanCover > 20,
      `assassinate_ruler yields both detected diplomacy penalties (${assassinateDetectedPenalty}) and clean cover (${assassinateCleanCover})`
    );
    check(
      abductSuccess > 70 && abductSuccess < 190,
      `abduct_heir captures heirs reliably under risk (${abductSuccess}/200)`
    );
    check(
      heistSuccess > 80 && heistBooksStolen === heistSuccess && heistDetectedPenalty > 15,
      `heist_treasury_books steals physical 'heist' Knowledge Books on every success (${heistBooksStolen}/${heistSuccess}) with detection risk`
    );
    check(
      avgHeistSilverReturn < SHADOW_OP_COSTS.heist_treasury_books,
      `Heist expected silver return (${avgHeistSilverReturn.toFixed(1)}) stays strictly < 50 Silver cost (zero arbitrage)`
    );
  }

  // ==========================================================================
  // 7. Free-Thinking Colony Innovation Lab Across Epochs (Day 10 .. Day 120+)
  // ==========================================================================
  {
    check(getInnovationEpochForDay(10) === 'frontier', 'Day 10 maps to frontier epoch');
    check(getInnovationEpochForDay(35) === 'civic', 'Day 35 maps to civic epoch');
    check(getInnovationEpochForDay(65) === 'industrial', 'Day 65 maps to industrial epoch');
    check(getInnovationEpochForDay(105) === 'ascendant', 'Day 105 maps to ascendant epoch');

    const frontierExp = proposeCreativeColonyExperiment(
      {
        day: 10,
        biome: 'tundra',
        season: 'winter',
        foodReserveDays: 3,
        colonistNames: ['Maren Vance', 'Torin Hale'],
      },
      35101
    );
    const frontierExpRepeat = proposeCreativeColonyExperiment(
      {
        day: 10,
        biome: 'tundra',
        season: 'winter',
        foodReserveDays: 3,
        colonistNames: ['Maren Vance', 'Torin Hale'],
      },
      35101
    );
    check(
      JSON.stringify(frontierExp) === JSON.stringify(frontierExpRepeat),
      'proposeCreativeColonyExperiment is 100% deterministic'
    );
    check(
      frontierExp.epoch === 'frontier' &&
        (frontierExp.proposerName === 'Maren Vance' || frontierExp.proposerName === 'Torin Hale') &&
        frontierExp.requiredDays >= 3 &&
        frontierExp.progressDays === 0,
      `Day 10 frontier proposal valid (${frontierExp.title} by ${frontierExp.proposerName})`
    );

    const civicExp = proposeCreativeColonyExperiment(
      {
        day: 35,
        biome: 'temperate',
        population: 12,
        hasRiverOrWater: true,
        colonistNames: ['Sera Kestrel'],
      },
      35202
    );
    check(
      civicExp.epoch === 'civic' &&
        (civicExp.id === 'exp_river_trade_barge_rig' ||
          civicExp.id === 'exp_grand_promenade_lighting' ||
          civicExp.domain === 'transport' ||
          civicExp.domain === 'architecture'),
      `Day 35 civic river colony proposes civic breakthrough (${civicExp.title})`
    );

    const industrialExp = proposeCreativeColonyExperiment(
      {
        day: 65,
        hasBionics: true,
        component: 6,
        colonistNames: ['Orin Falk'],
      },
      35303
    );
    check(
      industrialExp.epoch === 'industrial' && industrialExp.outcomeEffect.magnitudePct >= 20,
      `Day 65 industrial bionic colony proposes industrial breakthrough (${industrialExp.title})`
    );

    const ascendantExp = proposeCreativeColonyExperiment(
      {
        day: 100,
        hasFaithHall: true,
        hasBionics: true,
        colonistNames: ['Nadia Cross'],
      },
      35404
    );
    check(
      ascendantExp.epoch === 'ascendant' && ascendantExp.outcomeEffect.magnitudePct >= 30,
      `Day 100 ascendant colony proposes late-epoch breakthrough (${ascendantExp.title})`
    );

    // Continual invention: run 25 consecutive non-duplicate proposals from Day 10 to Day 130 (exhausting catalog into synthesis!).
    const seenIds = new Set<string>();
    const seenDomains = new Set<string>();
    const completedIds: string[] = [];
    for (let step = 0; step < 25; step++) {
      const day = 10 + step * 5;
      const exp = proposeCreativeColonyExperiment(
        {
          day,
          biome: step % 3 === 0 ? 'tundra' : step % 3 === 1 ? 'temperate' : 'desert',
          season: step % 2 === 0 ? 'winter' : 'summer',
          hasBionics: day >= 50,
          hasRiverOrWater: step % 2 === 0,
          hasLivestockOrMounts: true,
          hasFaithHall: true,
          recentRaidThreat: step % 4 === 0 ? 65 : 20,
          completedExperimentIds: completedIds,
        },
        6000 + step * 19
      );
      check(!seenIds.has(exp.id), `Proposal #${step + 1} (Day ${day}) is novel & non-duplicate (${exp.id})`);
      seenIds.add(exp.id);
      seenDomains.add(exp.domain);
      completedIds.push(exp.id);
    }
    check(
      seenIds.size === 25 && seenDomains.size >= 5,
      `AI Innovation Lab continually invents across 25 steps and ${seenDomains.size} distinct domains through Day 130+`
    );

    // Experiment funding (real resource spend) & advancement to completion.
    const labResources = { steel: 100, wood: 100, silver: 100, component: 10 };
    const lowResources = { steel: 0, wood: 0, silver: 0, component: 0 };
    check(
      !fundColonyExperiment(civicExp, lowResources).ok,
      'fundColonyExperiment rejects funding when resources are missing'
    );
    const funded = fundColonyExperiment(civicExp, labResources);
    check(funded.ok, 'fundColonyExperiment succeeds with adequate real resources');
    check(
      labResources.wood === 100 - (civicExp.cost.wood ?? 0) &&
        labResources.steel === 100 - (civicExp.cost.steel ?? 0) &&
        labResources.silver === 100 - (civicExp.cost.silver ?? 0),
      'fundColonyExperiment debits exact real resources'
    );
    const prog1 = advanceColonyExperiment(civicExp, 2, 10);
    check(!prog1.completed && prog1.progressDays > 0, 'Experiment advances partially without early completion');
    const prog2 = advanceColonyExperiment(civicExp, civicExp.requiredDays, 12);
    check(
      prog2.completed && prog2.progressDays === civicExp.requiredDays,
      'Experiment completes cleanly and yields outcomeEffect'
    );
  }

  // ==========================================================================
  // 8. Zero Math.random() Source Audit & < 5 KB Compact Save Serialization
  // ==========================================================================
  {
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = path.dirname(__filename);
    const modulePath = path.resolve(process.cwd(), 'src/game/systems/norlandCourtCombat.ts');
    const sourceText = await readFile(modulePath, 'utf8');
    const hasMathRandom = /Math\s*\.\s*random/.test(sourceText);
    check(!hasMathRandom, 'norlandCourtCombat.ts contains strictly zero Math.random() calls');

    // Build a full late-game state and verify < 5 KB serialization + clean round-trip.
    const state = createInitialNorlandCourtCombatState();
    state.lastSteppedDay = 108;
    state.mandates = [
      issueStewardMandate('stew-1', 10, 106),
      issueStewardMandate('stew-2', 8, 107),
      issueStewardMandate('stew-3', 7, 108),
    ];
    state.nobles = [
      {
        nobleId: 'n-1',
        name: 'Baron Valerius',
        loyalty: 24,
        ambition: 82,
        jealousy: 66,
        companionLongingDays: 7,
        personalSilver: 160,
        isSchemer: true,
        coupPlotProgress: 64,
        bribeTarget: 'guards',
      },
      {
        nobleId: 'n-2',
        name: 'Lady Elena',
        loyalty: 81,
        ambition: 54,
        jealousy: 12,
        companionLongingDays: 0,
        personalSilver: 95,
        isSchemer: false,
        hasPartner: true,
      },
      {
        nobleId: 'n-3',
        name: 'Count Orin',
        loyalty: 48,
        ambition: 61,
        jealousy: 35,
        companionLongingDays: 9,
        personalSilver: 70,
        isSchemer: false,
      },
    ];
    state.books = [
      {
        id: 'b-1',
        doctrineId: 'crucible_metallurgy',
        title: 'Codex of Crucible Metallurgy',
        copies: 2,
        masteredByPawnIds: ['p-1', 'p-2'],
        source: 'caravan',
      },
      {
        id: 'b-2',
        doctrineId: 'vault_metallurgy',
        title: 'Codex of Vault Metallurgy',
        copies: 1,
        masteredByPawnIds: ['p-3'],
        source: 'heist',
      },
      {
        id: 'b-3',
        doctrineId: 'high_masonry',
        title: 'Treatise on Bastion Masonry',
        copies: 0,
        masteredByPawnIds: [],
        source: 'vault',
      },
    ];
    state.lostDoctrines = ['high_masonry'];
    state.shadowOpLog = [
      { day: 92, kind: 'heist_treasury_books', targetFactionId: 'iron_barony', succeeded: true, detected: false, diplomacyPenalty: 0 },
      { day: 98, kind: 'abduct_heir', targetFactionId: 'ashen_crown', succeeded: true, detected: true, diplomacyPenalty: -32 },
      { day: 105, kind: 'assassinate_ruler', targetFactionId: 'ashen_crown', succeeded: false, detected: true, diplomacyPenalty: -35 },
    ];
    state.activeExperiments = [
      proposeCreativeColonyExperiment({ day: 100, hasFaithHall: true, hasBionics: true }, 999),
      proposeCreativeColonyExperiment({ day: 65, hasBionics: true, component: 4 }, 998),
    ];
    state.completedExperimentIds = [
      'exp_frost_tolerant_rice',
      'exp_cavalry_perimeter_patrol',
      'exp_grand_promenade_lighting',
      'exp_river_trade_barge_rig',
      'exp_overclocked_bionic_servo',
    ];

    const serialized = serializeNorlandCourtCombatState(state);
    const byteLen = new TextEncoder().encode(serialized).length;
    check(
      byteLen < NORLAND_STATE_MAX_BYTES,
      `Serialized Norland state strictly < 5 KB (got ${byteLen} bytes / ${NORLAND_STATE_MAX_BYTES})`
    );

    const restored = deserializeNorlandCourtCombatState(serialized);
    check(
      restored.version === 1 &&
        restored.lastSteppedDay === 108 &&
        restored.mandates.length === 3 &&
        restored.nobles.length === 3 &&
        restored.nobles[0].isSchemer === true &&
        restored.nobles[0].coupPlotProgress === 64 &&
        restored.books.length === 3 &&
        restored.lostDoctrines[0] === 'high_masonry' &&
        restored.shadowOpLog.length === 3 &&
        restored.activeExperiments.length === 2 &&
        restored.completedExperimentIds.length === 5,
      'Deserialize round-trip preserves all mandates, nobles, books, lostDoctrines, shadow ops, and experiments'
    );

    // Extreme stress test: overstuffed state still stays strictly < 5 KB!
    const hugeState = createInitialNorlandCourtCombatState();
    hugeState.lastSteppedDay = 250;
    for (let i = 0; i < 30; i++) {
      hugeState.mandates.push(issueStewardMandate(`steward-long-identifier-${i}`, 10, 240 + i));
      hugeState.nobles.push({
        nobleId: `noble-stress-${i}`,
        name: `Lord Stressful Name ${i}`,
        loyalty: 20,
        ambition: 85,
        jealousy: 60,
        companionLongingDays: 10,
        personalSilver: 300,
        isSchemer: true,
        coupPlotProgress: 80,
        bribeTarget: 'rival_faction',
      });
      hugeState.books.push({
        id: `book-stress-${i}`,
        doctrineId: `doctrine_stress_${i}`,
        title: `Very Long Historical Codex Volume ${i}`,
        copies: 2,
        masteredByPawnIds: ['p1', 'p2', 'p3', 'p4'],
        source: 'transcribed',
      });
      hugeState.shadowOpLog.push({
        day: 200 + i,
        kind: 'assassinate_ruler',
        targetFactionId: `faction_stress_${i}`,
        succeeded: true,
        detected: true,
        diplomacyPenalty: -45,
      });
      hugeState.completedExperimentIds.push(`exp_synth_completed_stress_entry_${i}`);
    }
    const hugeBytes = new TextEncoder().encode(serializeNorlandCourtCombatState(hugeState)).length;
    check(
      hugeBytes < NORLAND_STATE_MAX_BYTES,
      `Overstuffed stress state still compacts strictly < 5 KB (got ${hugeBytes} bytes)`
    );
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
    summary: `${assertions} assertions passed (4 Norland melee injury-ticket weapon roles, Pain>Mood & commander-fall routing, 3-day 7-10 building Steward mandates, low-loyalty schemer personal-Silver coups & companion longing, physical Knowledge Book study/transcribe/mortal-loss, 3 World Shadow Ops with zero arbitrage, Day 10-130+ AI Innovation Lab, 0 Math.random(), <5KB serialization)`,
  };
}

if (typeof process !== 'undefined' && process.argv[1]?.includes('wave35NorlandCourtCombatModule')) {
  runWave35NorlandCourtCombatModuleTests()
    .then((res) => {
      console.log(`${res.passed ? 'PASS' : 'FAIL'} [wave35NorlandCourtCombatModule]: ${res.summary}`);
      if (!res.passed) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
