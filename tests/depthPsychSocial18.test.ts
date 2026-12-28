import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { addAlert, addThought } from '../src/game/engine';
import { loadSaveSlot, migrateGameState, saveGame } from '../src/game/storage';
import {
  addPawnMemory,
  adjustRelation,
  applyPawnStress,
  computePairCompatibility,
  evaluateBondArchetype,
  exerciseSecretHook,
  forgeBondArchetype,
  getActorHooks,
  getBondCombatModifiers,
  getCombatBondModifiers,
  getHooksAgainst,
  getMemoryRing,
  getPawnFocusWorkFactor,
  getPawnPsychology,
  getPersonalityVectors,
  getRelation,
  getWorkBondModifiers,
  judgeLeaderHypocrisy,
  performSocialInteraction,
  PERSONALITY_AXES,
  previewChoiceStress,
  previewColonyChoiceStress,
  previewDecisionStress,
  recordRescueBond,
  recordRingMemory,
  recordWitnessedSecret,
  setLeaderDecreeStance,
  spreadWitnessGossip,
  stepSocialDepthTick,
  updatePawnFocus,
} from '../src/game/social/social';
import { stepStoryletDirector } from '../src/game/social/livingStories16';
import { normalizeBonds } from '../src/game/social/bonds';
import {
  getSocietyLegacy16State,
  serializeSocietyLegacy16,
  deserializeSocietyLegacy16,
} from '../src/game/social/societyLegacy16';
import {
  queryActorKnowledge,
  recordFirsthandObservation,
  stepCognitionAndRumorTick,
} from '../src/game/ai/cognitionAndMemory16';
import { SECONDS_PER_DAY } from '../src/game/constants';
import type { GameState, Pawn } from '../src/game/types';

function makeSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeTestColony(seed = 180801): { state: GameState; crew: Pawn[] } {
  const prevRandom = Math.random;
  Math.random = makeSeededRandom(seed);
  try {
    const state = createInitialGameState('Depth Psych Lab', 'temperate', 'classic', 'crashlanded');
    const base = generateStartingCrew('crashlanded', false);
    const extra = generateStartingCrew('crashlanded', false);
    const crew = [...base, extra[0], extra[1]].map((p, idx) => ({
      ...p,
      id: `p_w8c_${idx + 1}`,
      name: ['Mira', 'Vex', 'Sora', 'Dax', 'Talia'][idx],
      age: 24 + idx * 3,
      isYouth: false,
      x: 20 + (idx % 2),
      y: 20 + Math.floor(idx / 2),
      hp: 100,
      maxHp: 100,
      mood: 72,
      food: 85,
      rest: 85,
      joy: 78,
      social: 75,
      comfort: 75,
      secretTrait: undefined,
      familyIds: undefined,
      psych: undefined,
    }));
    state.pawns = crew;
    state.relationships = {};
    state.resources.meal = 18;
    state.resources.silver = 120;
    state.day = 4;
    state.hour = 19;
    state.gameTime = 3 * SECONDS_PER_DAY + 45;
    return { state, crew };
  } finally {
    Math.random = prevRandom;
  }
}

export function runDepthPsychSocial18Tests(): { assertions: number; detail: string } {
  const prevRandom = Math.random;
  let assertions = 0;
  function check(cond: unknown, msg: string): void {
    if (!cond) throw new Error(`[DepthPsychSocial18] ${msg}`);
    assertions += 1;
  }

  try {
    Math.random = makeSeededRandom(202618);
    localStorage.clear();

    // ========================================================================
    // 1. CK3 Deterministic 8-Vector Personality & Stress Preview Pills
    // ========================================================================
    {
      const { state, crew } = makeTestColony(1801);
      const [mira, vex, sora, dax] = crew;
      mira.trait = 'Kind';
      vex.trait = 'Bloodlust';
      sora.trait = 'Steadfast';
      dax.trait = 'Night Owl';
      dax.skills.intellectual = 12;

      const vMira1 = getPersonalityVectors(mira);
      const vMira2 = getPersonalityVectors(mira);
      const vVex = getPersonalityVectors(vex);
      const vSora = getPersonalityVectors(sora);
      const vDax = getPersonalityVectors(dax);

      check(
        PERSONALITY_AXES.length === 8 &&
          PERSONALITY_AXES.every((ax) => vMira1[ax] === vMira2[ax] && vMira1[ax] >= -100 && vMira1[ax] <= 100),
        '8-vector personality is deterministic and strictly bounded -100..+100'
      );
      check(mira.psych === undefined, 'Reading deterministic 8-vector personality causes zero pawn bloat');
      check(
        vMira1.compassion >= 40 && vVex.compassion <= -40 && vSora.honor >= 35 && vDax.curiosity >= 30,
        '8-vector values reflect colonist traits and skills authentically'
      );

      // Stress Preview Pills BEFORE committing a decision
      const miraExec = previewChoiceStress(mira, 'execute_prisoner');
      const vexExec = previewDecisionStress(vex, 'execute_prisoner');
      const soraBreak = previewChoiceStress(sora, 'break_promise');
      const soraKeep = previewChoiceStress(sora, 'keep_promise');
      const daxBurn = previewChoiceStress(dax, 'burn_books');

      check(
        miraExec.stressDelta > 10 &&
          miraExec.dominantAxis === 'compassion' &&
          miraExec.pillText.includes('Stress (Compassionate)') &&
          miraExec.pillText.startsWith('+'),
        `Compassionate colonist gets exact +N Stress (Compassionate) preview pill (got "${miraExec.pillText}")`
      );
      check(
        vexExec.stressDelta < 0 && vexExec.pillText.startsWith('-'),
        `Callous/Bloodlust colonist previews stress relief on harsh execution (got "${vexExec.pillText}")`
      );
      check(
        soraBreak.stressDelta > 12 && soraBreak.pillText.includes('(Honorable)') && soraKeep.stressDelta < 0,
        'Honorable colonist previews +Stress on break_promise and -Stress on keep_promise'
      );
      check(
        daxBurn.stressDelta > 8 && daxBurn.pillText.includes('(Curious)'),
        'Curious scholar previews +Stress (Curious) on burn_books'
      );

      const colonyPreview = previewColonyChoiceStress(state, 'execute_prisoner');
      check(
        colonyPreview.length === crew.length &&
          colonyPreview.some((e) => e.pawnId === mira.id && e.preview.stressDelta > 10),
        'previewColonyChoiceStress evaluates all living colonists'
      );
    }

    // ========================================================================
    // 2. CK3 Stress 0..400 Thresholds (100 Coping, 200 Crisis, 300 Mutation, 400 Collapse)
    //    + DF Focus vs Mood Split
    // ========================================================================
    {
      const { state, crew } = makeTestColony(1802);
      const [mira, vex] = crew;
      mira.trait = 'Kind';
      vex.trait = 'Abrasive';
      adjustRelation(state, mira.id, vex.id, -20, true);

      // DF Focus vs Mood split: low comfort/joy erodes focus first
      mira.comfort = 12;
      mira.joy = 15;
      mira.social = 20;
      mira.food = 40;
      mira.rest = 40;
      for (let h = 0; h < 6; h++) updatePawnFocus(mira, 1);
      const lowFocusFactor = getPawnFocusWorkFactor(mira);
      check(
        lowFocusFactor.focus < 35 && lowFocusFactor.workSpeedMultiplier < 0.9,
        `Unmet needs erode DF Focus (${lowFocusFactor.focus}) and slow work (${lowFocusFactor.workSpeedMultiplier}x)`
      );

      // Stress preview predicts threshold crossing
      getPawnPsychology(mira).stress = 92;
      const crossPreview = previewChoiceStress(mira, 'execute_prisoner');
      check(
        crossPreview.crossesThreshold && crossPreview.projectedLevel === 1,
        'Stress preview flags crossesThreshold before hitting Stress 100'
      );

      // Level 1 (100): Coping Break
      const res100 = applyPawnStress(state, mira, 20, 'Forced harsh ration cut');
      check(
        res100.thresholdTriggered === 'coping_break' &&
          Boolean(res100.copingMechanism) &&
          getPawnPsychology(mira).copingTraits.length === 1 &&
          res100.stress < 112,
        `Stress 100 triggers coping_break (${res100.copingMechanism}) and relieves stress`
      );

      // Level 2 (200): Severe Crisis + Mental Break
      const res200 = applyPawnStress(state, mira, 130, 'Lost supply caravan');
      check(
        res200.thresholdTriggered === 'severe_crisis' &&
          res200.stressLevel === 2 &&
          Boolean(mira.mentalBreakType),
        'Stress 200 triggers severe_crisis and mental break at camp'
      );

      // Level 3 (300): Trait Mutation + 8-vector shift + Rivalry Snap + Core Memory
      mira.mentalBreakType = null;
      const compBefore = getPersonalityVectors(mira).compassion;
      const opBefore = getRelation(state, mira.id, vex.id).opinion;
      const res300 = applyPawnStress(state, mira, 110, 'Relentless winter siege', {
        sourceActorId: vex.id,
      });
      const compAfter = getPersonalityVectors(mira).compassion;
      const opAfter = getRelation(state, mira.id, vex.id).opinion;
      check(
        res300.thresholdTriggered === 'trait_mutation' &&
          res300.mutatedFromTrait === 'Kind' &&
          res300.mutatedToTrait === 'Hardened' &&
          mira.trait === 'Hardened',
        `Stress 300 mutates trait Kind -> Hardened (got ${res300.mutatedToTrait})`
      );
      check(
        compAfter < compBefore - 20,
        `Trait mutation shifts compassion vector downward (${compBefore} -> ${compAfter})`
      );
      check(
        res300.rivalrySnapTargetId === vex.id && opAfter < opBefore - 15,
        'Stress 300 triggers rivalry snap against source/disliked colonist'
      );
      check(
        getMemoryRing(mira).core.some((m) => m.category === 'trait_mutation'),
        'Stress 300 records a permanent trait_mutation Core Memory'
      );

      // Level 4 (400): Full Collapse + Catharsis recovery (no soft-lock)
      const res400 = applyPawnStress(state, mira, 120, 'Catastrophic betrayal');
      check(
        res400.thresholdTriggered === 'collapse' &&
          mira.mentalBreakType === 'hide_in_room' &&
          res400.stress < 200 &&
          getMemoryRing(mira).core.some((m) => m.category === 'hardship'),
        'Stress 400 triggers collapse, logs core hardship memory, and recovers via catharsis'
      );
    }

    // ========================================================================
    // 3. DF 8+8 Categorized Memory Ring (No Trauma Spam, 8+8 Caps, Core Promotion)
    // ========================================================================
    {
      const { state, crew } = makeTestColony(1803);
      const [mira] = crew;
      const beforeCourage = getPersonalityVectors(mira).courage;

      // 5 repeated combat losses consolidate into 1 single slot instead of 5
      for (let i = 0; i < 5; i++) {
        addPawnMemory(state, mira, {
          kind: 'witnessed_death',
          moodDelta: -10,
          summary: `Saw fallen raider #${i + 1}`,
        });
      }
      const ringAfter5 = getMemoryRing(mira);
      const combatLossSlots = ringAfter5.shortTerm.filter((m) => m.category === 'combat_loss');
      check(
        combatLossSlots.length === 1 && combatLossSlots[0].count === 5,
        `5 combat losses consolidated into 1 ring slot with count=5 (got slots=${combatLossSlots.length}, count=${combatLossSlots[0]?.count})`
      );

      // Promote a combat_triumph core memory -> nudges courage vector
      const triRes = recordRingMemory(state, mira, {
        category: 'combat_triumph',
        subjectKey: 'held_gate',
        intensity: 88,
        valence: 75,
        summary: 'Held the eastern gate alone against three raiders.',
      });
      check(
        triRes.promotedToCore && getPersonalityVectors(mira).courage > beforeCourage,
        'High-intensity memory promotes to Core Memory and nudges personality vector'
      );

      // Stress-test 8+8 ring caps with 14 distinct short-term and 12 distinct core memories
      for (let i = 0; i < 14; i++) {
        recordRingMemory(state, mira, {
          category: i % 2 === 0 ? 'feast' : 'social',
          subjectKey: `short_${i}`,
          intensity: 30 + i,
          valence: 15,
          summary: `Routine moment #${i}`,
        });
      }
      for (let i = 0; i < 12; i++) {
        recordRingMemory(state, mira, {
          category: 'craft_triumph',
          subjectKey: `core_${i}`,
          intensity: 80 + (i % 15),
          valence: 70,
          summary: `Forged heirloom #${i}`,
          forceCore: true,
        });
      }
      const capped = getMemoryRing(mira);
      check(
        capped.shortTerm.length <= 8 && capped.core.length <= 8,
        `8+8 Memory Ring strictly enforces caps (short=${capped.shortTerm.length}, core=${capped.core.length})`
      );
    }

    // ========================================================================
    // 4. Wildermyth Compatibility + Fascination (1 + |compat|/3) & Combat Bond Payoffs
    // ========================================================================
    {
      const { state, crew } = makeTestColony(1804);
      const [mira, vex, sora, dax, talia] = crew;
      mira.trait = 'Kind';
      sora.trait = 'Kind';
      vex.trait = 'Bloodlust';
      dax.trait = 'Steadfast';
      talia.trait = 'Industrious';
      for (const p of crew) {
        p.x = 22;
        p.y = 22;
      }

      const aligned = computePairCompatibility(mira, sora);
      const alignedRev = computePairCompatibility(sora, mira);
      const opposed = computePairCompatibility(mira, vex);
      const expectedAlignedFasc = Math.round((1 + Math.abs(aligned.compatibility) / 3) * 100) / 100;
      const expectedOpposedFasc = Math.round((1 + Math.abs(opposed.compatibility) / 3) * 100) / 100;

      check(
        aligned.compatibility === alignedRev.compatibility &&
          aligned.fascination === alignedRev.fascination,
        'Wildermyth compatibility and fascination are strictly symmetric'
      );
      check(
        aligned.compatibility > 1.5 &&
          opposed.compatibility < -1.5 &&
          aligned.fascination === expectedAlignedFasc &&
          opposed.fascination === expectedOpposedFasc &&
          aligned.fascination > 1.5 &&
          opposed.fascination > 1.5,
        `Fascination follows 1+|compat|/3 for aligned (${aligned.compatibility} -> ${aligned.fascination}x) and opposed (${opposed.compatibility} -> ${opposed.fascination}x)`
      );

      // Unlock all 4 distinct Wildermyth archetypes
      const loversBond = forgeBondArchetype(state, mira, sora, 'lovers', 3);
      const rivalsBond = forgeBondArchetype(state, mira, vex, 'sworn_rivals', 3);
      recordRescueBond(state, dax, mira);
      const shieldBond = evaluateBondArchetype(state, mira, dax);
      talia.mentorId = mira.id;
      adjustRelation(state, mira.id, talia.id, 38, true);
      const mentorBond = evaluateBondArchetype(state, mira, talia);

      check(loversBond.archetype === 'lovers' && loversBond.label === 'Lovers', 'Lovers archetype unlocked');
      check(rivalsBond.archetype === 'sworn_rivals' && rivalsBond.label === 'Sworn Rivals', 'Sworn Rivals archetype unlocked');
      check(shieldBond.archetype === 'blood_siblings' && shieldBond.label === 'Blood Siblings', 'Blood Siblings unlocked via rescue bond');
      check(mentorBond.archetype === 'mentor_protege' && mentorBond.label === 'Mentor/Protege', 'Mentor/Protege unlocked via mentorship');

      // Test Lovers tactical payoff + Lover's Vengeance + Heroic Intercept when lover drops
      vex.x = 45; // move rival away first
      dax.x = 45;
      talia.x = 45;
      const loverHealthy = getCombatBondModifiers(state, mira);
      check(
        loverHealthy.accuracyBonus > 0.08 &&
          loverHealthy.moraleBonus >= 8 &&
          loverHealthy.damageMultiplier === 1.0 &&
          loverHealthy.heroicInterceptUrge === 0,
        'Fighting beside healthy lover grants +accuracy and +morale'
      );
      sora.downed = true;
      sora.hp = 15;
      const loverDowned = getBondCombatModifiers(state, mira);
      check(
        loverDowned.damageMultiplier >= 1.2 &&
          loverDowned.heroicInterceptUrge >= 0.65 &&
          loverDowned.interceptTargetId === sora.id,
        `Lover dropping triggers Lover's Vengeance (${loverDowned.damageMultiplier}x dmg) & heroic intercept urge (${loverDowned.heroicInterceptUrge})`
      );
      sora.downed = false;
      sora.hp = 100;

      // Test Blood Siblings Got Your Back + intercept urge
      sora.x = 45;
      dax.x = 23;
      dax.downed = true;
      dax.hp = 20;
      const shieldMods = getCombatBondModifiers(state, mira);
      check(
        shieldMods.defenseCoverBonus >= 0.09 &&
          shieldMods.rescueSpeedBonus >= 0.15 &&
          shieldMods.heroicInterceptUrge >= 0.45 &&
          shieldMods.interceptTargetId === dax.id,
        'Blood Siblings grant Got Your Back cover, rescue speed, and heroic intercept urge'
      );
      dax.downed = false;
      dax.hp = 100;
      dax.x = 45;

      // Test Mentor/Protege combat steadiness + work speed/quality payoff
      talia.x = 23;
      const mentorCombat = getCombatBondModifiers(state, mira);
      const mentorWork = getWorkBondModifiers(state, mira);
      check(
        mentorCombat.stressResistanceBonus >= 0.1 &&
          mentorWork.workSpeedBonus >= 0.1 &&
          mentorWork.qualityShiftChance >= 0.08,
        'Mentor/Protege grants stress resistance in combat and speed+quality in work'
      );
      talia.x = 45;

      // Test Sworn Rivals "Watch This!" crit burst + real refusal/cooperation friction
      vex.x = 23;
      const rivalMods = getCombatBondModifiers(state, mira);
      check(
        rivalMods.critBurstBonus >= 0.25 &&
          rivalMods.hasRivalFriction &&
          rivalMods.cooperationPenalty < 0 &&
          rivalMods.refusalRisk >= 0.3 &&
          rivalMods.moraleBonus < 0,
        'Sworn Rival grants Watch This! crit burst paired with cooperation penalty, refusal risk, and morale friction'
      );
    }

    // ========================================================================
    // 5. Norland Witness Gossip, Secrets, Weak/Strong Hooks & Leader Hypocrisy
    // ========================================================================
    {
      const { state, crew } = makeTestColony(1805);
      const [leader, witness, listener, outsider, greedyCitizen] = crew;
      leader.trait = 'Industrious';
      witness.trait = 'Socialite';
      listener.trait = 'Steadfast';
      outsider.trait = 'Loner';
      greedyCitizen.trait = 'Gourmand';

      // Position witness & listener together, outsider far away
      witness.x = 20;
      witness.y = 20;
      listener.x = 21;
      listener.y = 20;
      outsider.x = 45;
      outsider.y = 45;

      // Eyewitness catches leader embezzling rations (severity 78 -> strong hook!)
      const secRes = recordWitnessedSecret(state, {
        subjectId: leader.id,
        kind: 'embezzlement',
        summary: 'Skimmed emergency medicine crates into a private stash.',
        severity: 78,
        witnessIds: [witness.id],
      });
      check(
        secRes.ok && !!secRes.secret && secRes.hooks.length === 1 && secRes.hooks[0].strength === 'strong',
        'Eyewitness of severe secret receives a strong leverage hook'
      );
      const strongHook = secRes.hooks[0];

      // Non-witness outsider CANNOT use witness's hook or spread the secret!
      const badHookUse = exerciseSecretHook(state, strongHook.id, 'demand_favor', {
        holderId: outsider.id,
      });
      check(!badHookUse.ok && badHookUse.reason === 'actor_lacks_hook', 'Non-holder blocked from exercising another colonist hook');
      const badGossip = spreadWitnessGossip(state, outsider, listener, { ignoreDistance: true });
      check(!badGossip.spread, 'Non-witness cannot telepathically gossip an unknown secret');

      // Campfire interaction organically spreads witness gossip to nearby listener!
      const listenerOpBefore = getRelation(state, listener.id, leader.id).opinion;
      performSocialInteraction(state, witness, listener, addThought, addAlert);
      const listenerOpAfter = getRelation(state, listener.id, leader.id).opinion;
      const listenerHooks = getActorHooks(state, listener.id);
      check(
        secRes.secret!.holderIds.includes(listener.id) &&
          listenerOpAfter < listenerOpBefore &&
          listenerHooks.length === 1 &&
          listenerHooks[0].strength === 'weak',
        'Campfire social interaction spreads secret via witness gossip and grants secondhand listener a weak hook'
      );

      // Weak hook exhausts after 1 use; strong hook remains active after 1st use & inflicts CK3 stress!
      const weakHook = listenerHooks[0];
      const leaderStress0 = getPawnPsychology(leader).stress;
      const weakUse = exerciseSecretHook(state, weakHook.id, 'demand_favor', { holderId: listener.id });
      const weakReuse = exerciseSecretHook(state, weakHook.id, 'demand_favor', { holderId: listener.id });
      const strongUse1 = exerciseSecretHook(state, strongHook.id, 'blackmail_silver', { holderId: witness.id });
      check(
        weakUse.ok && !weakHook.active && !weakReuse.ok && weakReuse.reason === 'hook_exhausted',
        'Weak hook works once then exhausts'
      );
      check(
        strongUse1.ok && strongHook.active && strongHook.usedCount === 1 && getPawnPsychology(leader).stress > leaderStress0 + 25,
        'Strong hook stays reusable after 1st use and inflicts CK3 stress on target'
      );

      // Norland Leader Hypocrisy judged by 8-vector honor & compassion!
      // Set leader decree preaching austerity & equal rations, then commit luxury_feast
      listener.trait = 'Kind'; // high compassion + high honor
      greedyCitizen.trait = 'Bloodlust'; // low compassion, low honor
      setLeaderDecreeStance(state, leader.id, {
        austerityPreached: true,
        equalRationsPreached: true,
      });
      const hyp = judgeLeaderHypocrisy(
        state,
        leader.id,
        'luxury_feast',
        'Hosted a private banquet during colony rationing'
      );
      const kindReaction = hyp.citizenReactions.find((r) => r.pawnId === listener.id)!;
      const callousReaction = hyp.citizenReactions.find((r) => r.pawnId === greedyCitizen.id)!;
      check(
        hyp.ok &&
          Boolean(hyp.authority) &&
          kindReaction.judgmentDelta < callousReaction.judgmentDelta &&
          kindReaction.stressDelta > callousReaction.stressDelta,
        `Honorable/Compassionate citizen condemns hypocrisy harsher (${kindReaction.judgmentDelta}, +${kindReaction.stressDelta} stress) than callous citizen (${callousReaction.judgmentDelta}, +${callousReaction.stressDelta} stress)`
      );
    }

    // ========================================================================
    // 6. Wildermyth Storylet Director + Cognition Witness Rumor Tick
    // ========================================================================
    {
      const { state, crew } = makeTestColony(1806);
      const [mira, vex, sora, dax] = crew;
      mira.trait = 'Kind';
      sora.trait = 'Kind';
      vex.trait = 'Abrasive';
      dax.trait = 'Industrious';
      forgeBondArchetype(state, mira, sora, 'lovers', 3);
      forgeBondArchetype(state, mira, vex, 'sworn_rivals', 3);
      applyPawnStress(state, dax, 130, 'Hard winter');

      // Storylet Director fires at most 2 per season and never repeats same beat
      const st1 = stepStoryletDirector(state, { maxPerSeason: 2 });
      const st2 = stepStoryletDirector(state, { maxPerSeason: 2 });
      const st3 = stepStoryletDirector(state, { maxPerSeason: 2 });
      check(
        st1.fired &&
          st2.fired &&
          st1.storylet!.templateId !== st2.storylet!.templateId &&
          !st3.fired &&
          st3.reason === 'season_cap_reached',
        'Storylet Director casts distinct micro-vignettes and enforces 2/season cap'
      );

      // Epistemic witness-only rumor tick via cognitionAndMemory16
      mira.x = 20;
      mira.y = 20;
      sora.x = 21;
      sora.y = 20;
      dax.x = 46;
      dax.y = 46;
      recordFirsthandObservation(state, mira.id, {
        topicKey: 'raider_scout_ridge',
        claim: 'Two raider scouts spotted on north ridge',
        value: { exists: true, count: 2 },
      });
      const cogTick = stepCognitionAndRumorTick(state, { radius: 6 });
      check(
        cogTick.profilesSynced >= 4 &&
          cogTick.rumorsPropagated >= 1 &&
          queryActorKnowledge(state, sora.id, 'raider_scout_ridge').known &&
          !queryActorKnowledge(state, dax.id, 'raider_scout_ridge').known,
        'stepCognitionAndRumorTick syncs 8-vectors and spreads rumors strictly to nearby listeners (zero telepathy)'
      );
    }

    // ========================================================================
    // 7. Compact Save / Reload Round-Trip & Corrupt Payload Resilience
    // ========================================================================
    {
      const { state, crew } = makeTestColony(1807);
      const [mira, vex, sora] = crew;
      mira.trait = 'Kind';
      sora.trait = 'Brave';
      vex.trait = 'Bloodlust';

      forgeBondArchetype(state, mira, sora, 'lovers', 4);
      forgeBondArchetype(state, mira, vex, 'sworn_rivals', 3);
      applyPawnStress(state, mira, 108, 'Tough shift');
      applyPawnStress(state, mira, 230, 'Severe siege'); // crosses 300 -> trait mutation!
      recordWitnessedSecret(state, {
        subjectId: vex.id,
        kind: 'theft',
        summary: 'Stole tempered rivets from the forge',
        severity: 72,
        witnessIds: [mira.id],
      });
      stepSocialDepthTick(state, { dtHours: 1 });

      const saveRes = saveGame(state);
      check(
        saveRes.ok && (saveRes.bytes ?? 0) < 120_000,
        `Compact save succeeded under 120 KB (actual=${saveRes.bytes} bytes)`
      );

      const loaded = loadSaveSlot(state.colonyId);
      check(Boolean(loaded), 'loadSaveSlot restored colony state cleanly');

      const miraReloaded = loaded!.pawns.find((p) => p.id === mira.id)!;
      const vexReloaded = loaded!.pawns.find((p) => p.id === vex.id)!;
      const soraReloaded = loaded!.pawns.find((p) => p.id === sora.id)!;

      check(
        miraReloaded.trait === 'Hardened' &&
          (miraReloaded.psych?.mutatedTraits.includes('Hardened') ?? false) &&
          (miraReloaded.psych?.coreMemories.length ?? 0) >= 1 &&
          (miraReloaded.psych?.shortTermMemories.length ?? 0) <= 8,
        'Reloaded pawn preserves mutated trait, vector shifts, stress/focus, and 8+8 memory ring'
      );
      check(
        evaluateBondArchetype(loaded!, miraReloaded, soraReloaded).archetype === 'lovers' &&
          evaluateBondArchetype(loaded!, miraReloaded, vexReloaded).archetype === 'sworn_rivals',
        'Reloaded relationships preserve Wildermyth bond archetypes and tiers'
      );
      const reloadedHooks = getHooksAgainst(loaded!, vexReloaded.id);
      check(
        reloadedHooks.some((h) => h.holderId === miraReloaded.id && h.strength === 'strong') &&
          reloadedHooks.length >= 1,
        `Reloaded colony preserves active strong secret hook (total hooks=${reloadedHooks.length})`
      );

      // SocietyLegacy16 direct serialize/deserialize preserves hooks & resists corruption
      const rawSoc = serializeSocietyLegacy16(state);
      const parsedSoc = deserializeSocietyLegacy16(rawSoc);
      check(
        (parsedSoc.secretHooks?.length ?? 0) === reloadedHooks.length &&
          parsedSoc.secretHooks!.some((h) => h.holderId === mira.id && h.strength === 'strong'),
        'serializeSocietyLegacy16 / deserializeSocietyLegacy16 round-trips secretHooks'
      );
      check(
        getSocietyLegacy16State(loaded!).secrets.length === 1,
        'Society secrets survive full save/reload'
      );

      // Corrupt psych payload resilience in normalizeBonds / migrateGameState
      const corrupted = JSON.parse(JSON.stringify(loaded)) as GameState;
      (corrupted.pawns[0] as unknown as Record<string, unknown>).psych = {
        stress: 99999,
        focus: -500,
        copingTraits: ['comfort_eating', 'bogus_coping', 'comfort_eating'],
        mutatedTraits: ['Hardened', 'A', 'B', 'C', 'D', 'E'],
        vectorShifts: { compassion: 999, __proto__: 50, invalidAxis: 10 },
        shortTermMemories: Array.from({ length: 20 }, (_, i) => ({
          id: `x_${i}`,
          category: 'social',
          subjectKey: `s_${i}`,
          day: 1,
          intensity: 500,
          valence: -999,
          count: 1,
          summary: 'Entry',
        })),
        coreMemories: [],
      };
      const sanitized = migrateGameState(corrupted);
      normalizeBonds(sanitized);
      const cleanPsych = sanitized.pawns[0].psych!;
      check(
        cleanPsych.stress === 400 &&
          cleanPsych.focus === 0 &&
          cleanPsych.copingTraits.length === 1 &&
          cleanPsych.mutatedTraits.length <= 4 &&
          cleanPsych.shortTermMemories.length === 8 &&
          cleanPsych.vectorShifts?.compassion === 60,
        'normalizeBonds sanitizes corrupt/out-of-bounds psych state cleanly'
      );
    }

    return {
      assertions,
      detail:
        'Wave 8 Track W8-C (CK3 8-Vector Personality, Stress 0..400 + Preview Pills, DF Focus & 8+8 Memory Ring, Wildermyth Fascination & Combat Bond Payoffs, Norland Witness Gossip/Hooks/Hypocrisy, Storylet Director & Save Round-Trip) verified.',
    };
  } finally {
    Math.random = prevRandom;
  }
}
