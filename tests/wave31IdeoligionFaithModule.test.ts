import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CREED_PRESETS,
  CREED_PRESET_IDS,
  DISASTER_KINDS,
  IDEOLIGION_MEMES,
  MATRIARCH_PROPHECY_MIN_STANDING,
  PROPHECY_MAX_LEAD_DAYS,
  PROPHECY_MIN_LEAD_DAYS,
  RITUAL_DEFINITIONS,
  RITUAL_IDS,
  SPECIALIST_ROLES,
  SPECIALIST_ROLE_IDS,
  assignSpecialistRole,
  createColonistFaithState,
  createIdeoligionFaithState,
  createMatriarchState,
  deserializeIdeoligionFaithState,
  donateToMatriarch,
  evaluateDisasterImpact,
  getColonyIdeoligionModifiers,
  getCreedPreset,
  getFaithMoodModifiers,
  getSpecialistRoleDefinition,
  maybeIssueDisasterProphecy,
  performConversionSermon,
  revokeSpecialistRole,
  runIdeoligionRitual,
  serializeIdeoligionFaithState,
  stepDailyWorshipAndFaith,
  type CreedPresetId,
  type DisasterKind,
  type DisasterPreparationSnapshot,
} from '../src/game/systems/ideoligionFaith';

export async function runWave31IdeoligionFaithModuleTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const failures: string[] = [];

  const check = (cond: boolean, label: string) => {
    assertions += 1;
    if (!cond) {
      failures.push(label);
    }
  };

  // =========================================================================
  // 1. Full Spectrum of 5 Creeds, 8 Memes & PreceptRule Modifiers
  // =========================================================================
  check(CREED_PRESET_IDS.length === 5, 'Should define exactly 5 CreedPresetId values');
  check(IDEOLIGION_MEMES.length === 8, 'Should define all 8 IdeoligionMeme values');

  const expectedCreeds: CreedPresetId[] = [
    'church_of_dawn',
    'wilderness_pact',
    'iron_vanguard',
    'church_of_singularity',
    'archon_logic_creed',
  ];
  const coveredMemes = new Set<string>();
  for (const id of expectedCreeds) {
    const preset = getCreedPreset(id);
    check(Boolean(preset) && preset.id === id, `Preset ${id} should exist`);
    check(preset.memes.length >= 2, `Preset ${id} should define at least 2 memes`);
    for (const m of preset.memes) coveredMemes.add(m);
    const p = preset.precepts;
    check(p.researchMult > 0 && p.workMult > 0 && p.combatMult > 0, `Preset ${id} multipliers positive`);
    check(p.templeMoodBonus >= 5, `Preset ${id} has meaningful templeMoodBonus`);
    check(typeof p.captivePolicy === 'string' && p.captivePolicy.length > 0, `Preset ${id} has captivePolicy`);
  }
  for (const meme of IDEOLIGION_MEMES) {
    check(coveredMemes.has(meme), `Meme '${meme}' should be represented across the 5 creed presets`);
  }

  // Distinct gameplay identity across spectrum (Traditional -> Nature -> Martial -> Scholar -> AI Cult)
  check(
    CREED_PRESETS.church_of_dawn.precepts.captivePolicy === 'merciful' &&
      CREED_PRESETS.church_of_dawn.precepts.templeMoodBonus >= 8,
    'Church of Dawn values temples & merciful captive treatment'
  );
  check(
    CREED_PRESETS.wilderness_pact.precepts.bionicMoodBonus < 0 &&
      CREED_PRESETS.wilderness_pact.precepts.meatPenalty === 0,
    'Wilderness Pact dislikes bionics and honors ranching/hunting meat harmony'
  );
  check(
    CREED_PRESETS.iron_vanguard.precepts.combatMult >= 1.15,
    'Iron Vanguard grants strongest martial combat multiplier'
  );
  check(
    CREED_PRESETS.church_of_singularity.precepts.bionicMoodBonus >= 10 &&
      CREED_PRESETS.church_of_singularity.precepts.poweredTechMoodBonus > 0 &&
      CREED_PRESETS.church_of_singularity.precepts.meatPenalty < 0,
    'Church of Singularity AI Cult grants large bionic & powered-tech bonuses and dislikes crude meat'
  );
  check(
    CREED_PRESETS.archon_logic_creed.precepts.researchMult >= 1.25 &&
      CREED_PRESETS.archon_logic_creed.precepts.bionicMoodBonus > 0,
    'Archon Logic Creed grants highest scholar research boost and welcomes bionics'
  );

  // Mood modifier coverage across all 5 creeds
  const dawnFaith = createColonistFaithState('church_of_dawn', { certainty: 80, worshipNeed: 85 });
  const dawnCrueltyMood = getFaithMoodModifiers(dawnFaith, 'church_of_dawn', false, true, {
    recentCruelty: true,
  });
  check(
    dawnCrueltyMood.entries.some((e) => e.id === 'charity_cruelty_distress' && e.delta < 0),
    'Church of Dawn colonist suffers mood penalty on cruelty'
  );

  const wildFaith = createColonistFaithState('wilderness_pact', { certainty: 80, worshipNeed: 80 });
  const wildBionicMood = getFaithMoodModifiers(wildFaith, 'wilderness_pact', true, true, {
    hasLivestockOrTrees: true,
  });
  check(
    wildBionicMood.entries.some((e) => e.id === 'bionic_revulsion' && e.delta < 0) &&
      wildBionicMood.entries.some((e) => e.id === 'wilderness_harmony' && e.delta > 0),
    'Wilderness Pact dislikes bionics and gains harmony mood from groves & herds'
  );

  const vanguardFaith = createColonistFaithState('iron_vanguard', { certainty: 85, worshipNeed: 80 });
  const vanguardMood = getFaithMoodModifiers(vanguardFaith, 'iron_vanguard', true, true, {
    hasStrongDefenses: true,
  });
  check(
    vanguardMood.entries.some((e) => e.id === 'bastion_pride' && e.delta > 0),
    'Iron Vanguard gains mood from strong perimeter defenses'
  );

  const archonFaith = createColonistFaithState('archon_logic_creed', { certainty: 85, worshipNeed: 80 });
  const archonMood = getFaithMoodModifiers(archonFaith, 'archon_logic_creed', true, true, {
    hasBooksOrLibrary: true,
  });
  check(
    archonMood.entries.some((e) => e.id === 'preserved_archive' && e.delta > 0) &&
      archonMood.entries.some((e) => e.id === 'bionic_blessing' && e.delta > 0),
    'Archon Logic Creed gains mood from preserved archives and cognitive bionics'
  );

  // =========================================================================
  // 2. AI / Singularity Machine Cult Bionics Mood + Data-Communion Ritual
  // =========================================================================
  const aiCultState = createIdeoligionFaithState('church_of_singularity', {
    foundedDay: 1,
    colonistIds: ['ai_1', 'ai_2', 'ai_3', 'ai_4', 'ai_5'],
  });
  const bionicMood = getFaithMoodModifiers(
    aiCultState.colonists.ai_1,
    'church_of_singularity',
    true,
    true,
    { hasPoweredTech: true }
  );
  const unaugmentedMood = getFaithMoodModifiers(
    aiCultState.colonists.ai_2,
    'church_of_singularity',
    false,
    true,
    { hasPoweredTech: false }
  );
  check(
    bionicMood.entries.some((e) => e.id === 'bionic_blessing' && e.delta >= 10),
    'AI Cult colonist with bionics receives strong bionic_blessing mood bonus'
  );
  check(
    bionicMood.entries.some((e) => e.id === 'powered_tech_reverence' && e.delta > 0),
    'AI Cult colonist with powered tech receives powered_tech_reverence bonus'
  );
  check(
    unaugmentedMood.entries.some((e) => e.id === 'unaugmented_flesh' && e.delta < 0),
    'AI Cult colonist without bionics longs for cybernetic augmentation'
  );
  check(
    bionicMood.total >= unaugmentedMood.total + 15,
    'Bionic + powered-tech AI Cultist mood greatly exceeds unaugmented AI Cultist'
  );

  const crudeMeatMood = getFaithMoodModifiers(
    aiCultState.colonists.ai_1,
    'church_of_singularity',
    true,
    true,
    { ateCrudeMeat: true }
  );
  check(
    crudeMeatMood.entries.some((e) => e.id === 'meat_precept_penalty' && e.delta < 0),
    'AI Cult applies meatPenalty when eating crude organic meat'
  );

  // Assign Data-Chaplain (moral_guide) and hold Data-Communion ritual
  const assignChaplain = assignSpecialistRole(
    aiCultState,
    { id: 'ai_1', name: 'Nyx-9', skills: { social: 14 } },
    'moral_guide'
  );
  check(
    assignChaplain.ok && assignChaplain.title === 'Data-Chaplain',
    'AI Cult moral_guide receives Data-Chaplain title'
  );

  const modsBeforeCommunion = getColonyIdeoligionModifiers(aiCultState, 5);
  const communionRes = runIdeoligionRitual(aiCultState, {
    ritualId: 'data_communion',
    currentDay: 5,
    hasAltar: true,
    hasTemple: true,
    participantIds: ['ai_1', 'ai_2', 'ai_3', 'ai_4', 'ai_5'],
    moralGuideSocialSkill: 14,
    seed: 31001,
  });
  check(communionRes.ok, 'Data-Communion ritual succeeds');
  check(
    communionRes.quality === 'Inspiring' || communionRes.quality === 'Unforgettable',
    `Data-Communion in Machine Sanctum with Data-Chaplain achieves high quality (got ${communionRes.quality})`
  );
  check(
    communionRes.researchBonusPct >= 25 && communionRes.bionicMoodDelta >= 6,
    'Data-Communion yields real research speed & bionic morale bonuses'
  );
  check(
    communionRes.freeResourcesGranted === 0,
    'Data-Communion grants zero free resources'
  );

  const modsDuringCommunion = getColonyIdeoligionModifiers(aiCultState, 6);
  check(
    modsDuringCommunion.researchMult > modsBeforeCommunion.researchMult,
    'Active Data-Communion ritual genuinely raises colony researchMult'
  );

  const aiDailyWithBuff = stepDailyWorshipAndFaith(
    aiCultState,
    [
      { id: 'ai_1', name: 'Nyx-9', hasBionics: true },
      { id: 'ai_2', name: 'Vex', hasBionics: false },
    ],
    { hasAltar: true, hasTemple: true, hasPoweredTech: true, day: 6, seed: 31002 }
  );
  check(
    aiDailyWithBuff.moodByColonist.ai_1.entries.some(
      (e) => e.id === 'data_communion_bionic_euphoria' && e.delta > 0
    ),
    'Bionic colonist receives Data-Communion cybernetic resonance mood during active buff'
  );
  check(
    !aiDailyWithBuff.moodByColonist.ai_2.entries.some(
      (e) => e.id === 'data_communion_bionic_euphoria'
    ),
    'Non-bionic colonist does not receive bionic-only Data-Communion resonance'
  );

  // Cooldown enforcement on Data-Communion (4 days)
  const cooldownBlocked = runIdeoligionRitual(aiCultState, {
    ritualId: 'data_communion',
    currentDay: 7,
    hasAltar: true,
    hasTemple: true,
    participantIds: ['ai_1', 'ai_2'],
    seed: 31003,
  });
  check(
    !cooldownBlocked.ok &&
      cooldownBlocked.reason === 'on_cooldown' &&
      cooldownBlocked.cooldownRemainingDays === 2,
    'Data-Communion enforces 4-day cooldown accurately'
  );
  const afterCooldown = runIdeoligionRitual(aiCultState, {
    ritualId: 'data_communion',
    currentDay: 9,
    hasAltar: true,
    hasTemple: true,
    participantIds: ['ai_1', 'ai_2', 'ai_3'],
    seed: 31004,
  });
  check(afterCooldown.ok, 'Data-Communion succeeds once 4-day cooldown elapses');

  // =========================================================================
  // 3. Specialist Roles (Eligibility, 1-per-Role, Aura Bonuses, Role Expectations)
  // =========================================================================
  check(SPECIALIST_ROLE_IDS.length === 4, 'Should define all 4 SpecialistRoleId values');
  const roleState = createIdeoligionFaithState('church_of_dawn', {
    foundedDay: 1,
    colonistIds: ['c1', 'c2', 'c3', 'c4', 'c5'],
  });
  roleState.colonists.c_rival = createColonistFaithState('iron_vanguard', {
    certainty: 90,
    worshipNeed: 80,
  });
  roleState.colonists.c_lowcert = createColonistFaithState('church_of_dawn', {
    certainty: 30,
    worshipNeed: 80,
  });

  // Reject wrong creed, low certainty, insufficient skill
  const badCreedAssign = assignSpecialistRole(
    roleState,
    { id: 'c_rival', skills: { social: 12 } },
    'moral_guide'
  );
  check(!badCreedAssign.ok && badCreedAssign.reason === 'wrong_creed', 'Rejects rival-creed specialist');

  const lowCertAssign = assignSpecialistRole(
    roleState,
    { id: 'c_lowcert', skills: { crafting: 12 } },
    'production_specialist'
  );
  check(!lowCertAssign.ok && lowCertAssign.reason === 'low_certainty', 'Rejects low-certainty specialist');

  const lowSkillAssign = assignSpecialistRole(
    roleState,
    { id: 'c1', skills: { shooting: 3 } },
    'shooting_specialist'
  );
  check(
    !lowSkillAssign.ok && lowSkillAssign.reason === 'insufficient_skill',
    'Rejects low-skill specialist candidate'
  );

  // Assign all 4 roles cleanly
  const r1 = assignSpecialistRole(roleState, { id: 'c1', name: 'Sera', skills: { social: 10 } }, 'moral_guide');
  const r2 = assignSpecialistRole(
    roleState,
    { id: 'c2', name: 'Bram', skills: { crafting: 11 } },
    'production_specialist'
  );
  const r3 = assignSpecialistRole(
    roleState,
    { id: 'c3', name: 'Kael', skills: { shooting: 9 } },
    'shooting_specialist'
  );
  const r4 = assignSpecialistRole(
    roleState,
    { id: 'c4', name: 'Iris', skills: { intellectual: 13 } },
    'research_specialist'
  );
  check(r1.ok && r2.ok && r3.ok && r4.ok, 'All 4 eligible colonists assigned to their distinct specialist roles');
  check(
    getSpecialistRoleDefinition('production_specialist').bonuses.workSpeedMult > 1.3 &&
      getSpecialistRoleDefinition('shooting_specialist').bonuses.combatAccuracyBonus >= 0.2 &&
      getSpecialistRoleDefinition('research_specialist').bonuses.researchSpeedMult >= 1.35,
    'Specialist roles define strong real stat bonuses'
  );

  // Enforce 1 per role and 1 role per colonist
  const dupRole = assignSpecialistRole(
    roleState,
    { id: 'c5', name: 'Taro', skills: { social: 15 } },
    'moral_guide'
  );
  check(!dupRole.ok && dupRole.reason === 'role_already_filled', 'Enforces strictly 1 colonist per specialist role');

  const doubleRole = assignSpecialistRole(
    roleState,
    { id: 'c1', skills: { crafting: 12 } },
    'production_specialist'
  );
  check(
    !doubleRole.ok && doubleRole.reason === 'colonist_already_has_role',
    'Prevents one colonist from holding multiple specialist roles simultaneously'
  );

  // Replace existing cleanly
  const replaced = assignSpecialistRole(
    roleState,
    { id: 'c5', name: 'Taro', skills: { social: 15 } },
    'moral_guide',
    { replaceExisting: true }
  );
  check(
    replaced.ok &&
      replaced.previousHolderId === 'c1' &&
      roleState.colonists.c5.role === 'moral_guide' &&
      roleState.colonists.c1.role === undefined,
    'replaceExisting transfers specialist role cleanly and removes prior holder role'
  );

  // Verify colony aura modifiers from active specialists
  const specialistMods = getColonyIdeoligionModifiers(roleState);
  check(
    specialistMods.activeRoles.length === 4 &&
      specialistMods.workMult > CREED_PRESETS.church_of_dawn.precepts.workMult &&
      specialistMods.combatMult > CREED_PRESETS.church_of_dawn.precepts.combatMult &&
      specialistMods.researchMult > CREED_PRESETS.church_of_dawn.precepts.researchMult &&
      specialistMods.auraMoodBonus === SPECIALIST_ROLES.moral_guide.bonuses.auraMoodBonus,
    'Active specialists apply real colony-wide aura multipliers and mood aura'
  );

  // Verify role expectation mood (without temple vs with temple)
  const specialistNoTempleMood = getFaithMoodModifiers(
    roleState.colonists.c2,
    'church_of_dawn',
    false,
    false
  );
  const specialistWithTempleMood = getFaithMoodModifiers(
    roleState.colonists.c2,
    'church_of_dawn',
    false,
    true
  );
  check(
    specialistNoTempleMood.entries.some((e) => e.id === 'role_expectation' && e.delta < 0),
    'Specialist carries elevated role expectation mood penalty'
  );
  check(
    specialistWithTempleMood.entries.some((e) => e.id === 'role_temple_prestige' && e.delta > 0),
    'Temple + healthy worship grants role prestige bonus offsetting expectations'
  );

  check(revokeSpecialistRole(roleState, 'c4') && roleState.colonists.c4.role === undefined, 'Revoking specialist role succeeds');

  // =========================================================================
  // 4. Altar / Temple Worship Need, Certainty Decay & Emergent Schism Friction
  // =========================================================================
  const worshipState = createIdeoligionFaithState('wilderness_pact', {
    foundedDay: 1,
    colonistIds: ['w1', 'w2'],
  });
  const startWorship = worshipState.colonists.w1.worshipNeed;
  const startCert = worshipState.colonists.w1.certainty;

  // Step 5 days with NO Altar and NO Temple -> worship starves and certainty decays
  let lastNoVenueStep = stepDailyWorshipAndFaith(
    worshipState,
    [
      { id: 'w1', name: 'Rowan' },
      { id: 'w2', name: 'Eira' },
    ],
    { hasAltar: false, hasTemple: false, day: 2, seed: 31100 }
  );
  for (let d = 3; d <= 6; d++) {
    lastNoVenueStep = stepDailyWorshipAndFaith(
      worshipState,
      [
        { id: 'w1', name: 'Rowan' },
        { id: 'w2', name: 'Eira' },
      ],
      { hasAltar: false, hasTemple: false, day: d, seed: 31100 + d }
    );
  }
  check(
    worshipState.colonists.w1.worshipNeed < 10 && worshipState.colonists.w1.worshipNeed < startWorship,
    'Worship need drains toward 0 without Altar or Temple'
  );
  check(
    worshipState.colonists.w1.certainty < startCert,
    'Certainty decays when colonist worship need is starved'
  );
  check(
    lastNoVenueStep.worshipDeficitColonistIds.includes('w1') &&
      lastNoVenueStep.moodByColonist.w1.entries.some((e) => e.id === 'worship_deprived' && e.delta <= -5),
    'Worship-deprived colonists are flagged and receive negative worship_deprived mood'
  );

  const starvedWorship = worshipState.colonists.w1.worshipNeed;
  const decayedCert = worshipState.colonists.w1.certainty;

  // Build Altar -> refills worship and raises certainty
  const altarStep = stepDailyWorshipAndFaith(
    worshipState,
    [
      { id: 'w1', name: 'Rowan' },
      { id: 'w2', name: 'Eira' },
    ],
    { hasAltar: true, hasTemple: false, day: 7, seed: 31107 }
  );
  check(
    worshipState.colonists.w1.worshipNeed > starvedWorship &&
      worshipState.colonists.w1.certainty > decayedCert &&
      worshipState.colonists.w1.lastWorshipDay === 7,
    'Visiting an Altar refills worship need, raises certainty, and updates lastWorshipDay'
  );
  check(
    altarStep.moodByColonist.w1.entries.some((e) => e.id === 'altar_devotion' && e.delta > 0),
    'Altar grants positive altar_devotion mood'
  );

  // Upgrade to Temple + introduce rival-creed AI Cult newcomer -> schism friction!
  const beforeTempleWorship = worshipState.colonists.w1.worshipNeed;
  let schismStep = stepDailyWorshipAndFaith(
    worshipState,
    [
      { id: 'w1', name: 'Rowan' },
      { id: 'w2', name: 'Eira' },
      { id: 'w_new', name: 'Cyra', creedId: 'church_of_singularity', hasBionics: true, initialCertainty: 82 },
    ],
    { hasAltar: true, hasTemple: true, day: 8, seed: 31108 }
  );
  check(
    worshipState.colonists.w1.worshipNeed >= beforeTempleWorship + 25 &&
      schismStep.moodByColonist.w1.entries.some(
        (e) => e.id === 'temple_reverence' && e.delta === CREED_PRESETS.wilderness_pact.precepts.templeMoodBonus
      ),
    'Temple refills worship faster and grants full templeMoodBonus'
  );
  check(
    schismStep.rivalCreedColonistIds.includes('w_new') &&
      schismStep.moodByColonist.w_new.entries.some((e) => e.id === 'rival_creed_friction' && e.delta < 0) &&
      schismStep.schismTension > 0 &&
      schismStep.frictionEvents.length > 0,
    'Rival-creed newcomer triggers emergent ideological friction and raises schism tension'
  );

  // Step 3 more days with rival present -> schism tension escalates to high/moderate and shakes certainty
  for (let d = 9; d <= 11; d++) {
    schismStep = stepDailyWorshipAndFaith(
      worshipState,
      [
        { id: 'w1', name: 'Rowan' },
        { id: 'w2', name: 'Eira' },
        { id: 'w_new', name: 'Cyra', creedId: 'church_of_singularity', hasBionics: true },
      ],
      { hasAltar: true, hasTemple: true, day: d, seed: 31100 + d }
    );
  }
  check(
    schismStep.schismTension >= 55 &&
      (schismStep.schismRisk === 'high' || schismStep.schismRisk === 'critical'),
    `Prolonged rival presence escalates schism risk (tension=${schismStep.schismTension}, risk=${schismStep.schismRisk})`
  );

  // =========================================================================
  // 5. Moral Guide Conversion Sermon -> Certainty Drops to 0 -> Clean Conversion
  // =========================================================================
  const guideActor = {
    id: 'w1',
    name: 'Rowan',
    socialSkill: 11,
    faith: worshipState.colonists.w1,
  };
  const rivalTarget = {
    id: 'w_new',
    name: 'Cyra',
    socialSkill: 4,
    intellectualSkill: 8,
    faith: worshipState.colonists.w_new,
  };

  // Non-guide rejected first
  const unordainedAttempt = performConversionSermon(guideActor, rivalTarget, 31200, worshipState);
  check(
    !unordainedAttempt.ok && unordainedAttempt.reason === 'not_moral_guide',
    'Non-Moral-Guide cannot perform conversion sermons'
  );

  // Ordain w1 as Moral Guide (Grove Speaker)
  worshipState.colonists.w1.certainty = 85;
  const ordainRes = assignSpecialistRole(
    worshipState,
    { id: 'w1', name: 'Rowan', skills: { social: 11 } },
    'moral_guide'
  );
  check(ordainRes.ok && worshipState.colonists.w1.role === 'moral_guide', 'Moral Guide ordained');

  // Same-creed sermon rejected
  const sameCreedRes = performConversionSermon(
    guideActor,
    { id: 'w2', name: 'Eira', socialSkill: 3, faith: worshipState.colonists.w2 },
    31201,
    worshipState
  );
  check(!sameCreedRes.ok && sameCreedRes.reason === 'same_creed', 'Cannot run conversion sermon on same-creed member');

  // Repeated deterministic conversion sermons drive certainty down to 0 and convert cleanly
  let converted = false;
  let sermons = 0;
  let prevCert = rivalTarget.faith.certainty;
  for (let i = 0; i < 6 && !converted; i++) {
    const res = performConversionSermon(guideActor, rivalTarget, 31210 + i, worshipState);
    sermons += 1;
    check(res.ok && res.certaintyDrop > 0, `Conversion sermon #${sermons} succeeded with positive drop`);
    if (res.converted) {
      converted = true;
      check(
        res.remainingOldCertainty === 0 &&
          res.newCreedId === 'wilderness_pact' &&
          rivalTarget.faith.creedId === 'wilderness_pact' &&
          rivalTarget.faith.certainty === 50 &&
          worshipState.totalConversions === 1,
        'When rival certainty hits 0, target converts cleanly to colony creed at 50% fresh certainty'
      );
    } else {
      check(
        rivalTarget.faith.certainty < prevCert,
        `Non-converting sermon #${sermons} strictly reduced rival certainty`
      );
      prevCert = rivalTarget.faith.certainty;
    }
  }
  check(converted && sermons >= 2 && sermons <= 5, `Conversion took realistic multi-sermon arc (${sermons} sermons)`);

  // =========================================================================
  // 6. All 5 Rituals, Cooldowns (3-5 days), Quality Spectrum & Zero Free Spam
  // =========================================================================
  check(RITUAL_IDS.length === 5, 'Should define all 5 IdeoligionRitualId ceremonies');
  for (const rid of RITUAL_IDS) {
    const cd = RITUAL_DEFINITIONS[rid].cooldownDays;
    check(cd >= 3 && cd <= 5, `Ritual '${rid}' cooldown (${cd}d) is within 3-5 days`);
  }

  const ritualState = createIdeoligionFaithState('church_of_dawn', {
    foundedDay: 1,
    colonistIds: ['r1', 'r2', 'r3', 'r4', 'r5', 'r6'],
  });
  assignSpecialistRole(ritualState, { id: 'r1', name: 'Elena', skills: { social: 16 } }, 'moral_guide');

  // Reject empty participants
  const emptyRitual = runIdeoligionRitual(ritualState, {
    ritualId: 'dawn_sermon',
    currentDay: 2,
    hasAltar: true,
    hasTemple: true,
    participantIds: [],
    seed: 31300,
  });
  check(!emptyRitual.ok && emptyRitual.reason === 'no_participants', 'Ritual rejects empty participant list');

  // Poor/Boring quality with no Altar/Temple, 1 participant, no Moral Guide
  const poorRitual = runIdeoligionRitual(ritualState, {
    ritualId: 'data_communion',
    currentDay: 2,
    hasAltar: false,
    hasTemple: false,
    participantIds: ['r2'],
    hasMoralGuide: false,
    seed: 31301,
  });
  check(
    poorRitual.ok && (poorRitual.quality === 'Poor' || poorRitual.quality === 'Boring'),
    `Minimal ritual without venue/guide rolls low quality (got ${poorRitual.quality})`
  );
  check(poorRitual.freeResourcesGranted === 0, 'Poor ritual grants zero free resources');

  // High-quality Dawn Sermon, Harvest Blessing, Lantern Vigil, Funeral Rite
  const standingBeforeRituals = ritualState.matriarch.standing;
  const dawnSermon = runIdeoligionRitual(ritualState, {
    ritualId: 'dawn_sermon',
    currentDay: 3,
    hasAltar: true,
    hasTemple: true,
    participantIds: ['r1', 'r2', 'r3', 'r4', 'r5', 'r6'],
    moralGuideSocialSkill: 16,
    seed: 31302,
  });
  check(
    dawnSermon.ok &&
      (dawnSermon.quality === 'Inspiring' || dawnSermon.quality === 'Unforgettable') &&
      dawnSermon.recruitmentBonusPct >= 15 &&
      dawnSermon.matriarchStandingDelta > 0 &&
      dawnSermon.freeResourcesGranted === 0 &&
      ritualState.matriarch.standing > standingBeforeRituals,
    'Grand Dawn Sermon rolls Inspiring/Unforgettable, boosts recruitment & Matriarch standing with 0 free resources'
  );

  const harvestBlessing = runIdeoligionRitual(ritualState, {
    ritualId: 'harvest_blessing',
    currentDay: 4,
    hasAltar: true,
    hasTemple: true,
    participantIds: ['r1', 'r2', 'r3', 'r4'],
    moralGuideSocialSkill: 16,
    seed: 31303,
  });
  check(
    harvestBlessing.ok && harvestBlessing.workBonusPct > 10 && harvestBlessing.freeResourcesGranted === 0,
    'Harvest Blessing grants real workBonusPct with zero free resource spam'
  );

  const lanternVigil = runIdeoligionRitual(ritualState, {
    ritualId: 'lantern_vigil',
    currentDay: 5,
    hasAltar: true,
    hasTemple: true,
    participantIds: ['r1', 'r2', 'r3', 'r4'],
    moralGuideSocialSkill: 16,
    seed: 31304,
  });
  check(
    lanternVigil.ok && lanternVigil.griefRelief && lanternVigil.matriarchStandingDelta > 0 && lanternVigil.freeResourcesGranted === 0,
    'Lantern Vigil comforts grief and improves Matriarch standing'
  );

  const funeralRite = runIdeoligionRitual(ritualState, {
    ritualId: 'funeral_rite',
    currentDay: 6,
    hasAltar: true,
    hasTemple: true,
    participantIds: ['r1', 'r2', 'r3'],
    moralGuideSocialSkill: 16,
    seed: 31305,
  });
  check(
    funeralRite.ok && funeralRite.mourningResolved && funeralRite.griefRelief && funeralRite.freeResourcesGranted === 0,
    'Funeral Rite resolves mourning and relieves grief cleanly'
  );

  // =========================================================================
  // 7. Norland Matriarch Diplomacy, Paid Silver Tithe & 5-8d Prophecy vs <= -25 Blind Strike
  // =========================================================================
  check(MATRIARCH_PROPHECY_MIN_STANDING === -25, 'Matriarch prophecy standing threshold is -25');
  check(
    PROPHECY_MIN_LEAD_DAYS === 5 && PROPHECY_MAX_LEAD_DAYS === 8,
    'Prophecy lead window is strictly 5..8 days'
  );

  // Paid Silver donation checks
  const mat = createMatriarchState(-32);
  const zeroDonate = donateToMatriarch(mat, 100, 0, 10);
  check(!zeroDonate.ok && zeroDonate.reason === 'invalid_amount', 'Rejects non-positive Silver donation');

  const brokeDonate = donateToMatriarch(mat, 30, 80, 10);
  check(
    !brokeDonate.ok &&
      brokeDonate.reason === 'insufficient_silver' &&
      brokeDonate.remainingSilver === 30 &&
      mat.standing === -32,
    'Rejects donation exceeding silverStock with zero free standing'
  );

  // While standing is -32 (<= -25), disasters MUST strike blind!
  const blindAtMinus32 = maybeIssueDisasterProphecy(mat, 10, 31401, {
    hasAltar: true,
    hasTemple: true,
    forcedKind: 'frontier_pox',
  });
  check(
    !blindAtMinus32.issued &&
      !blindAtMinus32.earlyWarning &&
      blindAtMinus32.blindStrike &&
      blindAtMinus32.reason === 'standing_too_low' &&
      mat.activeProphecy === null &&
      blindAtMinus32.unannouncedDisaster !== null &&
      blindAtMinus32.unannouncedDisaster.daysUntilImpact === 0,
    'Standing -32 (<= -25) receives NO early warning and triggers blind strike'
  );

  // Exact boundary test: standing === -25 MUST STILL strike blind!
  const matExactBoundary = createMatriarchState(-25);
  const blindAtMinus25 = maybeIssueDisasterProphecy(matExactBoundary, 10, 31402, {
    hasAltar: true,
    hasTemple: true,
    forcedKind: 'crop_blight',
  });
  check(
    !blindAtMinus25.issued &&
      !blindAtMinus25.earlyWarning &&
      blindAtMinus25.blindStrike &&
      matExactBoundary.activeProphecy === null,
    'Exact standing -25 (<= -25) receives NO early warning (heresy boundary)'
  );

  // Missing Altar & Temple even with +40 standing -> NO early warning!
  const matWarmNoAltar = createMatriarchState(40);
  const blindNoAltar = maybeIssueDisasterProphecy(matWarmNoAltar, 10, 31403, {
    hasAltar: false,
    hasTemple: false,
    forcedKind: 'fleshwolf_pack',
  });
  check(
    !blindNoAltar.issued &&
      !blindNoAltar.earlyWarning &&
      blindNoAltar.blindStrike &&
      blindNoAltar.reason === 'no_altar_or_temple' &&
      matWarmNoAltar.activeProphecy === null,
    'Missing Altar and Temple prevents early prophecy even with high standing'
  );

  // Paid Silver donation rescues standing from -32 above -25!
  const paidDonate = donateToMatriarch(mat, 120, 60, 11);
  check(
    paidDonate.ok &&
      paidDonate.silverSpent === 60 &&
      paidDonate.remainingSilver === 60 &&
      paidDonate.standingDelta > 0 &&
      mat.standing > -25,
    `Paid 60 Silver tithe debits Silver honestly and raises standing above -25 (now ${mat.standing})`
  );

  // Verify 5-8 day lead window across 32 deterministic seeds when standing > -25 and Altar built
  const observedLeads = new Set<number>();
  for (let i = 0; i < 32; i++) {
    const mProbe = createMatriarchState(i === 0 ? -24 : 15);
    const res = maybeIssueDisasterProphecy(mProbe, 20 + i, 31500 + i * 17, {
      hasAltar: true,
      hasTemple: false,
    });
    const lead = res.prophecy ? res.prophecy.impactDay - res.prophecy.warningIssuedDay : -1;
    check(
      res.issued &&
        res.earlyWarning &&
        !res.blindStrike &&
        res.prophecy !== null &&
        lead >= 5 &&
        lead <= 8 &&
        res.prophecy.daysUntilImpact === lead,
      `Seed ${i} prophecy (standing=${mProbe.standing}) forecasts 5-8 days ahead (lead=${lead})`
    );
    observedLeads.add(lead);
  }
  check(
    observedLeads.size >= 3,
    `5-8 day prophecy range spans multiple lead values deterministically (saw ${Array.from(observedLeads).sort().join(',')})`
  );

  // Test ALL 4 disasters: Early Warning Prepared vs Early Warning Unprepared vs Blind Strike
  check(DISASTER_KINDS.length === 4, 'Should define all 4 DisasterKind events');

  const strongPrepByDisaster: Record<DisasterKind, DisasterPreparationSnapshot> = {
    frontier_pox: { medicineStock: 16, wallStrength: 40, foodReserve: 55, guards: 2 },
    crop_blight: { medicineStock: 8, wallStrength: 30, foodReserve: 80, guards: 2 },
    fleshwolf_pack: { medicineStock: 8, wallStrength: 90, foodReserve: 40, guards: 5 },
    drifter_migrant_wave: { medicineStock: 6, wallStrength: 70, foodReserve: 65, guards: 4 },
  };
  const weakPrep: DisasterPreparationSnapshot = {
    medicineStock: 0,
    wallStrength: 10,
    foodReserve: 5,
    guards: 0,
  };

  for (const kind of DISASTER_KINDS) {
    // A. Early-warned & prepared colony
    const mWarn = createMatriarchState(15);
    const prophRes = maybeIssueDisasterProphecy(mWarn, 30, 31600, {
      hasAltar: true,
      hasTemple: false,
      forcedKind: kind,
    });
    check(
      prophRes.issued && prophRes.earlyWarning && prophRes.prophecy !== null,
      `Early prophecy issued for ${kind}`
    );
    const preparedImpact = evaluateDisasterImpact(prophRes.prophecy!, strongPrepByDisaster[kind]);
    check(
      preparedImpact.prepared &&
        !preparedImpact.wasBlindStrike &&
        preparedImpact.warningLeadDays >= 5 &&
        preparedImpact.warningLeadDays <= 8 &&
        preparedImpact.severityTier === 'contained' &&
        preparedImpact.finalSeverity <= 30 &&
        prophRes.prophecy!.resolved === true,
      `Prepared colony contains ${kind} after 5-8d warning (severity=${preparedImpact.finalSeverity})`
    );

    // B. Early-warned but unprepared colony
    const mWarnUnprep = createMatriarchState(15);
    const unprepProph = maybeIssueDisasterProphecy(mWarnUnprep, 30, 31600, {
      hasAltar: true,
      hasTemple: false,
      forcedKind: kind,
    });
    const unpreparedImpact = evaluateDisasterImpact(unprepProph.prophecy!, weakPrep);
    check(
      !unpreparedImpact.prepared &&
        unpreparedImpact.finalSeverity > preparedImpact.finalSeverity + 35,
      `Unprepared colony suffers much worse ${kind} impact (${unpreparedImpact.finalSeverity} vs ${preparedImpact.finalSeverity})`
    );

    // C. Blind strike (standing <= -25) with same stockpiles vs early-warned prepared
    const mBlind = createMatriarchState(-40);
    const blindRes = maybeIssueDisasterProphecy(mBlind, 30, 31600, {
      hasAltar: true,
      hasTemple: true,
      forcedKind: kind,
    });
    check(
      !blindRes.issued &&
        !blindRes.earlyWarning &&
        blindRes.blindStrike &&
        blindRes.unannouncedDisaster !== null,
      `Blind strike occurs for ${kind} when standing <= -25`
    );
    const blindImpact = evaluateDisasterImpact(
      blindRes.unannouncedDisaster!,
      strongPrepByDisaster[kind]
    );
    check(
      blindImpact.wasBlindStrike &&
        !blindImpact.prepared &&
        blindImpact.finalSeverity > preparedImpact.finalSeverity + 30,
      `Blind strike ${kind} deals strictly worse severity (${blindImpact.finalSeverity}) than early-warned prepared (${preparedImpact.finalSeverity})`
    );

    // D. Domain-specific loss realism
    if (kind === 'frontier_pox') {
      check(
        preparedImpact.estimatedLosses.medicineUsed > 0 &&
          unpreparedImpact.estimatedLosses.injuredColonists > preparedImpact.estimatedLosses.injuredColonists,
        'frontier_pox consumes medicine and inflicts more casualties when unprepared'
      );
    } else if (kind === 'crop_blight') {
      check(
        unpreparedImpact.estimatedLosses.cropLossPct > preparedImpact.estimatedLosses.cropLossPct + 30,
        'crop_blight causes heavy crop loss when unprepared'
      );
    } else if (kind === 'fleshwolf_pack') {
      check(
        unpreparedImpact.estimatedLosses.wallDamage > preparedImpact.estimatedLosses.wallDamage &&
          unpreparedImpact.estimatedLosses.injuredColonists > preparedImpact.estimatedLosses.injuredColonists,
        'fleshwolf_pack breaches walls and injures colonists when unguarded'
      );
    } else if (kind === 'drifter_migrant_wave') {
      check(
        unpreparedImpact.estimatedLosses.foodDrain > preparedImpact.estimatedLosses.foodDrain,
        'drifter_migrant_wave drains heavier food reserves when unprepared'
      );
    }
  }

  // =========================================================================
  // 8. Zero Math.random(), Reproducible Determinism & Compact < 3 KB Serialization
  // =========================================================================
  const thisDir = dirname(fileURLToPath(import.meta.url));
  const modulePath = resolve(process.cwd(), 'src/game/systems/ideoligionFaith.ts');
  const moduleSource = readFileSync(modulePath, 'utf8');
  check(!moduleSource.includes('Math.random'), 'ideoligionFaith.ts contains zero Math.random() calls');

  // Reproducibility check with identical seed
  const runDeterministicScenario = (seed: number) => {
    const st = createIdeoligionFaithState('church_of_singularity', {
      foundedDay: 1,
      colonistIds: ['p1', 'p2', 'p3', 'p4'],
    });
    assignSpecialistRole(st, { id: 'p1', name: 'Aya', skills: { social: 12 } }, 'moral_guide');
    assignSpecialistRole(st, { id: 'p2', name: 'Orin', skills: { intellectual: 13 } }, 'research_specialist');
    stepDailyWorshipAndFaith(
      st,
      [
        { id: 'p1', hasBionics: true },
        { id: 'p2', hasBionics: true },
        { id: 'p3', hasBionics: false },
        { id: 'p4', creedId: 'church_of_dawn', initialCertainty: 70 },
      ],
      { hasAltar: true, hasTemple: true, hasPoweredTech: true, day: 4, seed }
    );
    runIdeoligionRitual(st, {
      ritualId: 'data_communion',
      currentDay: 4,
      hasAltar: true,
      hasTemple: true,
      participantIds: ['p1', 'p2', 'p3'],
      moralGuideSocialSkill: 12,
      seed: seed + 1,
    });
    donateToMatriarch(st.matriarch, 100, 40, 4);
    maybeIssueDisasterProphecy(st.matriarch, 4, seed + 2, { hasAltar: true, hasTemple: true });
    return serializeIdeoligionFaithState(st, 4);
  };
  const snapA = runDeterministicScenario(994411);
  const snapB = runDeterministicScenario(994411);
  check(snapA === snapB, 'Identical seeds produce byte-for-byte identical serialized faith state');

  // Compactness (< 3 KB) even for a large 10-colonist colony with all roles, cooldowns, buff & prophecy
  const largeState = createIdeoligionFaithState('church_of_singularity', {
    foundedDay: 1,
    colonistIds: ['p01', 'p02', 'p03', 'p04', 'p05', 'p06', 'p07', 'p08', 'p09', 'p10'],
  });
  assignSpecialistRole(largeState, { id: 'p01', skills: { social: 12 } }, 'moral_guide');
  assignSpecialistRole(largeState, { id: 'p02', skills: { crafting: 12 } }, 'production_specialist');
  assignSpecialistRole(largeState, { id: 'p03', skills: { shooting: 12 } }, 'shooting_specialist');
  assignSpecialistRole(largeState, { id: 'p04', skills: { intellectual: 12 } }, 'research_specialist');
  for (const rid of RITUAL_IDS) {
    runIdeoligionRitual(largeState, {
      ritualId: rid,
      currentDay: 12,
      hasAltar: true,
      hasTemple: true,
      participantIds: ['p01', 'p02', 'p03', 'p04', 'p05'],
      moralGuideSocialSkill: 12,
      seed: 31900,
    });
  }
  donateToMatriarch(largeState.matriarch, 200, 80, 12);
  maybeIssueDisasterProphecy(largeState.matriarch, 12, 31901, { hasAltar: true, hasTemple: true });

  const serializedCompact = serializeIdeoligionFaithState(largeState, 12);
  const compactBytes = Buffer.byteLength(serializedCompact, 'utf8');
  const rawBytes = Buffer.byteLength(JSON.stringify(largeState), 'utf8');
  check(
    compactBytes < 3072 && rawBytes < 3072,
    `Serialized 10-colonist full state stays compact < 3 KB (compact=${compactBytes}B, raw=${rawBytes}B)`
  );

  // Round-trip deserialization & corruption resilience
  const restored = deserializeIdeoligionFaithState(serializedCompact);
  check(
    restored !== null &&
      restored.colonyCreed === 'church_of_singularity' &&
      Object.keys(restored.colonists).length === 10 &&
      restored.colonists.p01.role === 'moral_guide' &&
      restored.colonists.p04.role === 'research_specialist' &&
      restored.matriarch.activeProphecy !== null &&
      restored.matriarch.activeProphecy.id === largeState.matriarch.activeProphecy?.id &&
      restored.activeRitualBuff?.ritualId === 'funeral_rite',
    'deserializeIdeoligionFaithState round-trips full state with exact fidelity'
  );
  check(
    deserializeIdeoligionFaithState('{broken json') === null &&
      deserializeIdeoligionFaithState('{"version":99}') === null,
    'deserializeIdeoligionFaithState safely rejects malformed or unknown-version payloads'
  );

  const passed = failures.length === 0;
  const summary = passed
    ? `Wave 31 Ideoligion/Faith/AI-Cult/Matriarch tests passed (${assertions} assertions, 10-colonist save=${compactBytes}B < 3 KB)`
    : `Wave 31 Ideoligion/Faith tests FAILED (${failures.length} of ${assertions}): ${failures.join(' | ')}`;

  return { passed, assertions, summary };
}
