import fs from 'node:fs';
import path from 'node:path';
import {
  CATHARSIS_DURATION_DAYS,
  CATHARSIS_MOOD_BONUS,
  CRAFT_QUALITY_LABELS,
  CRAFT_QUALITY_TIERS,
  EXTREME_BREAK_THRESHOLD,
  GO_FRENZY_MOVE_SPEED_BONUS_PCT,
  INSPIRATION_CATALOG,
  INSPIRATION_DURATION_DAYS,
  INSPIRATION_IDS,
  INSPIRATION_MIN_MOOD,
  INSPIRED_CREATIVITY_TIER_BOOST,
  INSPIRED_SURGERY_MAX_CHANCE,
  INSPIRED_SURGERY_SAFETY_BONUS,
  INSPIRED_TRADE_MARGIN_BONUS_PCT,
  INSULT_MOOD_PENALTY,
  JOY_KIND_CATALOG,
  JOY_KINDS,
  JOY_MULTIPLIER_BORED,
  JOY_MULTIPLIER_FRESH,
  JOY_TOLERANCE_DAILY_DECAY,
  MAJOR_BREAK_THRESHOLD,
  MENTAL_BREAK_CATALOG,
  MENTAL_BREAK_IDS,
  MINOR_BREAK_THRESHOLD,
  MOOD_MENTAL_SAVE_MAX_BYTES,
  ROOM_IMPRESSIVENESS_CATALOG,
  ROOM_IMPRESSIVENESS_TIERS,
  ROOM_ROLE_LABELS,
  ROOM_ROLES,
  SHOOT_FRENZY_ACCURACY_BONUS_PCT,
  applyInspiredCreativityTier,
  calculateRoomImpressiveness,
  computeInspiredTradeQuote,
  computeJoyToleranceMultiplier,
  consumeColonistInspiration,
  createRimworldMoodMentalState,
  deserializeMoodMentalFromSave,
  getMoodMentalDigest,
  getMoodMentalSaveBytes,
  recordColonistJoyActivity,
  registerColonyRoom,
  sanitizePlainEnglishLabel,
  serializeMoodMentalForSave,
  stepMoodMentalDaily,
  type InspirationId,
  type JoyKind,
  type MentalBreakId,
  type RimworldMoodMentalState,
  type RoomImpressivenessTier,
} from '../src/game/systems/rimworldMoodMental';

const SNAKE_CASE_REGEX = /\b[a-z]+_[a-z0-9_]+\b/;

export async function runWave61RimworldMoodMentalTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const failures: string[] = [];

  const check = (cond: boolean, message: string): void => {
    assertions += 1;
    if (!cond) {
      failures.push(message);
    }
  };

  // --------------------------------------------------------------------------
  // 1. Catalog & Constant Integrity
  // --------------------------------------------------------------------------
  check(JOY_KINDS.length === 7, `Expected 7 joy kinds, got ${JOY_KINDS.length}`);
  check(
    ROOM_IMPRESSIVENESS_TIERS.length === 7,
    `Expected 7 room impressiveness tiers, got ${ROOM_IMPRESSIVENESS_TIERS.length}`
  );
  check(ROOM_ROLES.length === 5, `Expected 5 room roles, got ${ROOM_ROLES.length}`);
  check(MENTAL_BREAK_IDS.length === 7, `Expected 7 mental breaks, got ${MENTAL_BREAK_IDS.length}`);
  check(INSPIRATION_IDS.length === 6, `Expected 6 inspirations, got ${INSPIRATION_IDS.length}`);
  check(
    JOY_TOLERANCE_DAILY_DECAY === 8 &&
      JOY_MULTIPLIER_FRESH === 1.0 &&
      JOY_MULTIPLIER_BORED === 0.15,
    'Joy tolerance decay (-8%/day) and multiplier bounds (1.0x -> 0.15x) match RimWorld spec'
  );
  check(
    MINOR_BREAK_THRESHOLD === 35 &&
      MAJOR_BREAK_THRESHOLD === 22 &&
      EXTREME_BREAK_THRESHOLD === 10,
    '3-tier mental break thresholds are exact (Minor <35, Major <22, Extreme <10)'
  );
  check(
    CATHARSIS_MOOD_BONUS === 25 && CATHARSIS_DURATION_DAYS === 2.5,
    'Catharsis bonus is exact (+25 mood for 2.5 days)'
  );
  check(
    INSPIRATION_MIN_MOOD === 80 &&
      INSPIRATION_DURATION_DAYS === 4 &&
      INSPIRED_CREATIVITY_TIER_BOOST === 2 &&
      INSPIRED_SURGERY_SAFETY_BONUS === 0.30 &&
      GO_FRENZY_MOVE_SPEED_BONUS_PCT === 35 &&
      SHOOT_FRENZY_ACCURACY_BONUS_PCT === 25 &&
      INSPIRED_TRADE_MARGIN_BONUS_PCT === 12,
    'Inspiration constants match exact RimWorld Wave 61 spec'
  );
  check(
    MOOD_MENTAL_SAVE_MAX_BYTES === 2560,
    `Save byte budget must be 2560 bytes (< 2.5 KB), got ${MOOD_MENTAL_SAVE_MAX_BYTES}`
  );

  // --------------------------------------------------------------------------
  // 2. 7-Kind Joy Variety, Tolerance (1.0x -> 0.15x) & -8%/day Decay
  // --------------------------------------------------------------------------
  check(
    computeJoyToleranceMultiplier(0) === 1.0,
    `0% tolerance must yield 1.0x joy multiplier (got ${computeJoyToleranceMultiplier(0)})`
  );
  check(
    computeJoyToleranceMultiplier(50) === 0.575,
    `50% tolerance must yield 0.575x joy multiplier (got ${computeJoyToleranceMultiplier(50)})`
  );
  check(
    computeJoyToleranceMultiplier(100) === 0.15,
    `100% tolerance must yield 0.15x joy multiplier (got ${computeJoyToleranceMultiplier(100)})`
  );

  const joyInit = createRimworldMoodMentalState({
    seed: 6102,
    day: 1,
    colonists: [
      { id: 'c-monotone', name: 'Bram', joyLevel: 20 },
      { id: 'c-varied', name: 'Lina', joyLevel: 20 },
    ],
  });

  // Reject zero/negative duration (zero freebies)
  const badJoy = recordColonistJoyActivity(joyInit, {
    colonistId: 'c-monotone',
    joyKind: 'solitary_walk',
    durationHours: 0,
  });
  check(
    !badJoy.result.ok && badJoy.result.joyGained === 0,
    'Zero-duration recreation must be rejected with zero freebie joy'
  );

  // Immutability check
  let monoState = joyInit;
  const firstWalk = recordColonistJoyActivity(monoState, {
    colonistId: 'c-monotone',
    joyKind: 'solitary_walk',
    durationHours: 1,
  });
  check(
    joyInit.totalJoySessions === 0 && joyInit.colonists[0].joyTolerance.solitary_walk === 0,
    'recordColonistJoyActivity must not mutate input state'
  );
  check(
    firstWalk.result.ok &&
      firstWalk.result.toleranceBefore === 0 &&
      firstWalk.result.toleranceMultiplier === 1.0 &&
      firstWalk.result.toleranceAfter === 18 &&
      firstWalk.result.joyGained === 11,
    `First solitary walk should give 1.0x full joy (11) and +18% tolerance`
  );

  // Repeat same joy kind until tolerance hits 100% -> 0.15x floor
  monoState = firstWalk.state;
  const walkGains: number[] = [firstWalk.result.joyGained];
  for (let i = 0; i < 6; i += 1) {
    const step = recordColonistJoyActivity(monoState, {
      colonistId: 'c-monotone',
      joyKind: 'solitary_walk',
      durationHours: 1,
    });
    monoState = step.state;
    walkGains.push(step.result.joyGained);
  }
  const boredWalk = recordColonistJoyActivity(monoState, {
    colonistId: 'c-monotone',
    joyKind: 'solitary_walk',
    durationHours: 1,
  });
  monoState = boredWalk.state;

  check(
    walkGains[0] > walkGains[2] && walkGains[2] > walkGains[5],
    `Repeating the same joy kind must monotonically shrink joy gain (${walkGains.join(' -> ')})`
  );
  check(
    boredWalk.result.toleranceBefore === 100 &&
      boredWalk.result.toleranceMultiplier === 0.15 &&
      boredWalk.result.freshnessAfter === 'Bored' &&
      boredWalk.result.joyVarietyMoodDelta === -4,
    `At 100% tolerance, multiplier must hit 0.15x, freshness Bored, variety penalty -4`
  );

  // Daily decay (-8%/day) reduces 100% -> 92% -> 84% and half-day -> 80%
  const decay1 = stepMoodMentalDaily(monoState, {
    colonists: [{ id: 'c-monotone', mood: 55 }],
    deltaDays: 1,
  });
  check(
    decay1.report.toleranceDecayApplied === 8 &&
      decay1.state.colonists[0].joyTolerance.solitary_walk === 92,
    `1 day must decay tolerance by exact -8% (100 -> ${decay1.state.colonists[0].joyTolerance.solitary_walk})`
  );
  const decay2 = stepMoodMentalDaily(decay1.state, {
    colonists: [{ id: 'c-monotone', mood: 55 }],
    deltaDays: 0.5,
  });
  check(
    decay2.report.toleranceDecayApplied === 4 &&
      decay2.state.colonists[0].joyTolerance.solitary_walk === 88,
    `0.5 day must decay tolerance by exact -4% (92 -> ${decay2.state.colonists[0].joyTolerance.solitary_walk})`
  );

  // Varied colony across all 7 recreation kinds (Tavern + Hearth + Game Hall + Art + Dream Dome + Festival)
  let variedState = joyInit;
  let variedTotalJoy = 0;
  let lastVarietyResult = firstWalk.result;
  for (const kind of JOY_KINDS) {
    const res = recordColonistJoyActivity(variedState, {
      colonistId: 'c-varied',
      joyKind: kind,
      durationHours: 1,
      festivalActive: kind === 'social_hearth',
      roomImpressivenessTier: kind === 'tavern_brew' ? 'very_impressive' : undefined,
    });
    variedState = res.state;
    variedTotalJoy += res.result.joyGained;
    lastVarietyResult = res.result;
    check(
      res.result.ok && res.result.toleranceMultiplier === 1.0,
      `Rotating fresh joy kind ${kind} must enjoy full 1.0x multiplier`
    );
  }
  const monotoneTotalJoy = walkGains.reduce((a, b) => a + b, 0);
  check(
    variedTotalJoy > monotoneTotalJoy * 2.2,
    `7-kind varied colony (${variedTotalJoy.toFixed(1)} joy) must vastly outperform repetitive 1-kind grinding (${monotoneTotalJoy.toFixed(1)} joy)`
  );
  check(
    lastVarietyResult.distinctJoyKinds === 7 && lastVarietyResult.joyVarietyMoodDelta === 8,
    `All 7 distinct recreation kinds must award +8 Recreation Variety mood (got ${lastVarietyResult.distinctJoyKinds} kinds, +${lastVarietyResult.joyVarietyMoodDelta})`
  );

  // --------------------------------------------------------------------------
  // 3. Authentic RimWorld 7-Tier Room Impressiveness & Filth Bottleneck Damping
  // --------------------------------------------------------------------------
  const tierFixtures: Array<{
    expected: RoomImpressivenessTier;
    area: number;
    wealth: number;
    beauty: number;
    cleanliness: number;
  }> = [
    { expected: 'awful', area: 4, wealth: 30, beauty: -3, cleanliness: -3.0 },
    { expected: 'dull', area: 9, wealth: 180, beauty: -0.5, cleanliness: -1.0 },
    { expected: 'mediocre', area: 16, wealth: 450, beauty: 0.5, cleanliness: 0.0 },
    { expected: 'decent', area: 24, wealth: 1100, beauty: 2.0, cleanliness: 0.0 },
    { expected: 'slightly_impressive', area: 36, wealth: 2400, beauty: 4.0, cleanliness: 0.1 },
    { expected: 'very_impressive', area: 60, wealth: 5500, beauty: 7.0, cleanliness: 0.3 },
    { expected: 'unbelievably_impressive', area: 110, wealth: 16000, beauty: 12.0, cleanliness: 0.7 },
  ];

  let prevScore = -1;
  for (const fx of tierFixtures) {
    const rep = calculateRoomImpressiveness({
      name: `Test ${ROOM_IMPRESSIVENESS_CATALOG[fx.expected].label} Hall`,
      role: 'dining_room',
      area: fx.area,
      wealth: fx.wealth,
      beauty: fx.beauty,
      cleanliness: fx.cleanliness,
    });
    check(
      rep.tier === fx.expected,
      `Expected tier ${fx.expected}, got ${rep.tier} (score=${rep.score})`
    );
    check(
      rep.score > prevScore,
      `Room tier score must strictly ascend (${prevScore} < ${rep.score} for ${fx.expected})`
    );
    prevScore = rep.score;
  }

  // Huge, wealthy, gorgeous room covered in filth MUST stay Awful/Dull until cleaned!
  const hugeFilthyAwful = calculateRoomImpressiveness({
    name: 'Filthy Grand Hall',
    role: 'throne_room',
    area: 120,
    wealth: 18000,
    beauty: 12,
    cleanliness: -4.0,
  });
  check(
    hugeFilthyAwful.tier === 'awful' &&
      hugeFilthyAwful.filthBottleneckActive &&
      hugeFilthyAwful.dampedByBottleneck &&
      hugeFilthyAwful.bottleneckFactor === 'cleanliness',
    `Huge wealthy room at cleanliness -4.0 must stay Awful due to filth damping (got ${hugeFilthyAwful.tier}, score=${hugeFilthyAwful.score})`
  );

  const hugeDirtyDull = calculateRoomImpressiveness({
    name: 'Dirty Grand Hall',
    role: 'dining_room',
    area: 120,
    wealth: 18000,
    beauty: 12,
    cleanliness: -2.5,
  });
  check(
    (hugeDirtyDull.tier === 'awful' || hugeDirtyDull.tier === 'dull') &&
      hugeDirtyDull.filthBottleneckActive,
    `Huge wealthy room at cleanliness -2.5 must remain Awful/Dull (got ${hugeDirtyDull.tier}, score=${hugeDirtyDull.score})`
  );

  // Cleaning the exact same room restores Unbelievably Impressive!
  const hugeCleaned = calculateRoomImpressiveness({
    name: 'Cleaned Grand Hall',
    role: 'throne_room',
    area: 120,
    wealth: 18000,
    beauty: 12,
    cleanliness: 0.7,
  });
  check(
    hugeCleaned.tier === 'unbelievably_impressive' &&
      !hugeCleaned.filthBottleneckActive &&
      hugeCleaned.roleBuff.moodDelta === 10 &&
      hugeCleaned.roleBuff.workSpeedBonusPct === 15 &&
      hugeCleaned.roleBuff.royalPrestigeBonus === 28,
    `Cleaning the huge room must restore Unbelievably Impressive Throne Room (+10 mood, +15% work, +28 prestige; got ${hugeCleaned.tier})`
  );

  // Cramped tiny space bottleneck
  const tinyGoldCloset = calculateRoomImpressiveness({
    name: 'Tiny Gold Closet',
    role: 'bedroom',
    area: 3,
    wealth: 18000,
    beauty: 12,
    cleanliness: 0.6,
  });
  check(
    (tinyGoldCloset.tier === 'awful' || tinyGoldCloset.tier === 'dull') &&
      tinyGoldCloset.bottleneckFactor === 'area' &&
      tinyGoldCloset.dampedByBottleneck,
    `Tiny 3-tile closet must be bottlenecked by Room Space (got ${tinyGoldCloset.tier}, bottleneck=${tinyGoldCloset.bottleneckFactor})`
  );

  // All 5 Room Role Buff checks (Bedroom, Dining, Rec, Hospital, Throne)
  const pristineAllRoles = calculateRoomImpressiveness({
    name: 'Grand Citadel Ward',
    role: 'hospital',
    area: 110,
    wealth: 16000,
    beauty: 12,
    cleanliness: 0.7,
  });
  check(
    pristineAllRoles.allRoleBuffs.bedroom.moodDelta === 7 &&
      pristineAllRoles.allRoleBuffs.dining_room.moodDelta === 8 &&
      pristineAllRoles.allRoleBuffs.rec_room.moodDelta === 8 &&
      pristineAllRoles.allRoleBuffs.rec_room.joyGainBonusPct === 30 &&
      pristineAllRoles.allRoleBuffs.hospital.moodDelta === 7 &&
      pristineAllRoles.allRoleBuffs.hospital.medicalTendBonusPct === 20 &&
      pristineAllRoles.allRoleBuffs.hospital.immunityGainBonusPct === 12 &&
      pristineAllRoles.allRoleBuffs.throne_room.moodDelta === 10 &&
      pristineAllRoles.allRoleBuffs.throne_room.royalPrestigeBonus === 28,
    'All 5 room roles deliver exact Unbelievably Impressive buffs'
  );

  // Dirty hospital never gives positive medical bonuses
  const dirtyHospital = calculateRoomImpressiveness({
    name: 'Bloodstained Clinic',
    role: 'hospital',
    area: 60,
    wealth: 6000,
    beauty: 5,
    cleanliness: -2.0,
  });
  check(
    dirtyHospital.roleBuff.medicalTendBonusPct <= 0 &&
      dirtyHospital.roleBuff.immunityGainBonusPct <= 0,
    'Dirty hospital must never grant positive medical tend or immunity buffs'
  );

  // --------------------------------------------------------------------------
  // 4. 3-Tier Mental Breaks (All 7 Breaks), Real Impacts & Catharsis (+25 / 2.5d)
  // --------------------------------------------------------------------------

  // 4a. Stable mood (>= 35) never breaks across 25 days
  let stableState = createRimworldMoodMentalState({
    seed: 1001,
    day: 1,
    colonists: [
      { id: 's1', name: 'Dax' },
      { id: 's2', name: 'Mira' },
    ],
  });
  for (let d = 0; d < 25; d += 1) {
    const step = stepMoodMentalDaily(stableState, {
      colonists: [
        { id: 's1', mood: 35 },
        { id: 's2', mood: 62 },
      ],
    });
    stableState = step.state;
  }
  check(
    stableState.totalBreaksTriggered === 0,
    `Mood >= 35 must trigger 0 breaks over 25 days (got ${stableState.totalBreaksTriggered})`
  );

  // 4b. Minor breaks (< 35, >= 22) trigger all 3 authentic minor breaks & never major/extreme
  const seenMinorBreaks = new Set<MentalBreakId>();
  let foodBingeVerified = false;
  let foodBingeZeroClampVerified = false;
  for (let seed = 100; seed < 140; seed += 1) {
    let st = createRimworldMoodMentalState({
      seed,
      day: 1,
      colonists: [
        { id: 'm1', name: 'Orin' },
        { id: 'm2', name: 'Tessa' },
        { id: 'm3', name: 'Kael' },
      ],
    });
    for (let d = 0; d < 6; d += 1) {
      const mealsInput = foodBingeVerified ? 2 : 10;
      const step = stepMoodMentalDaily(st, {
        colonists: [
          { id: 'm1', mood: 28 },
          { id: 'm2', mood: 26 },
          { id: 'm3', mood: 30 },
        ],
        colonyMealsAvailable: mealsInput,
      });
      st = step.state;
      for (const br of step.report.triggeredBreaks) {
        seenMinorBreaks.add(br.breakId);
        check(
          br.severity === 'minor',
          `Mood 26-30 must only trigger Minor breaks, got ${br.breakId} (${br.severity})`
        );
        if (br.breakId === 'food_binge') {
          if (mealsInput === 10 && br.mealsConsumed === 4 && step.report.remainingColonyMeals === 6) {
            foodBingeVerified = true;
          } else if (
            mealsInput === 2 &&
            br.mealsConsumed === 2 &&
            step.report.remainingColonyMeals === 0
          ) {
            foodBingeZeroClampVerified = true;
          }
        }
      }
      if (seenMinorBreaks.size === 3 && foodBingeVerified && foodBingeZeroClampVerified) break;
    }
    if (seenMinorBreaks.size === 3 && foodBingeVerified && foodBingeZeroClampVerified) break;
  }
  check(
    seenMinorBreaks.has('sad_wander') &&
      seenMinorBreaks.has('food_binge') &&
      seenMinorBreaks.has('hide_in_room'),
    `All 3 Minor breaks must occur deterministically (saw: ${[...seenMinorBreaks].join(', ')})`
  );
  check(
    foodBingeVerified,
    'Food Binge must deduct real 4 meals from colony stockpile (10 -> 6)'
  );
  check(
    foodBingeZeroClampVerified,
    'Food Binge with only 2 meals available must deduct 2 and stop at 0 (zero negative meals / zero freebies)'
  );

  // 4c. Major breaks (< 22, >= 10): insulting_spree, tantrum (65 HP real structure damage), daze
  const seenMajorBreaks = new Set<MentalBreakId>();
  let tantrumDamageVerified = false;
  let insultingSpreePeerPenaltyVerified = false;
  for (let seed = 200; seed < 260; seed += 1) {
    let st = createRimworldMoodMentalState({
      seed,
      day: 1,
      colonists: [
        { id: 'peer-a', name: 'Nora' },
        { id: 'maj-1', name: 'Vex' },
        { id: 'peer-b', name: 'Soren' },
      ],
    });
    for (let d = 0; d < 5; d += 1) {
      const step = stepMoodMentalDaily(st, {
        colonists: [
          { id: 'peer-a', mood: 60 },
          { id: 'maj-1', mood: 15 },
          { id: 'peer-b', mood: 60 },
        ],
        colonyStructures: [{ id: 'st-table', name: 'Oak Dining Table', hp: 100, maxHp: 100 }],
      });
      st = step.state;
      for (const br of step.report.triggeredBreaks) {
        seenMajorBreaks.add(br.breakId);
        check(
          br.severity === 'major',
          `Mood 15 must only trigger Major breaks, got ${br.breakId} (${br.severity})`
        );
        if (br.breakId === 'tantrum') {
          const dmg = step.report.structureDamages[0];
          if (dmg && dmg.damageApplied === 65 && dmg.remainingHp === 35 && !dmg.destroyed) {
            tantrumDamageVerified = true;
          }
        }
        if (br.breakId === 'insulting_spree' && br.insultedColonistIds.includes('peer-a') && br.insultedColonistIds.includes('peer-b')) {
          // Verify BOTH peers (before and after breaker in array) feel -6 penalty next day!
          const nextStep = stepMoodMentalDaily(st, {
            colonists: [
              { id: 'peer-a', mood: 60 },
              { id: 'maj-1', mood: 55 },
              { id: 'peer-b', mood: 60 },
            ],
          });
          const sumA = nextStep.report.colonistSummaries.find((s) => s.colonistId === 'peer-a');
          const sumB = nextStep.report.colonistSummaries.find((s) => s.colonistId === 'peer-b');
          if (
            sumA &&
            sumB &&
            sumA.insultPenalty === INSULT_MOOD_PENALTY &&
            sumA.effectiveMood === 54 &&
            sumB.insultPenalty === INSULT_MOOD_PENALTY &&
            sumB.effectiveMood === 54
          ) {
            insultingSpreePeerPenaltyVerified = true;
          }
        }
      }
      if (seenMajorBreaks.size === 3 && tantrumDamageVerified && insultingSpreePeerPenaltyVerified) {
        break;
      }
    }
    if (seenMajorBreaks.size === 3 && tantrumDamageVerified && insultingSpreePeerPenaltyVerified) {
      break;
    }
  }
  check(
    seenMajorBreaks.has('insulting_spree') &&
      seenMajorBreaks.has('tantrum') &&
      seenMajorBreaks.has('daze'),
    `All 3 Major breaks must occur deterministically (saw: ${[...seenMajorBreaks].join(', ')})`
  );
  check(
    tantrumDamageVerified,
    'Tantrum must deal exact 65 HP real damage to a colony structure (100 -> 35 HP)'
  );
  check(
    insultingSpreePeerPenaltyVerified,
    'Insulting Spree must inflict -6 mood penalty on peers symmetrically next cycle'
  );

  // 4d. Extreme break (< 10): berserk_rage + lethal structure destruction + violentHostility
  let extremeState = createRimworldMoodMentalState({
    seed: 303,
    day: 1,
    colonists: [{ id: 'ex-1', name: 'Riven' }],
  });
  let extremeTriggered = false;
  let extremeDestroyedCrate = false;
  for (let d = 0; d < 5 && !extremeTriggered; d += 1) {
    const step = stepMoodMentalDaily(extremeState, {
      colonists: [{ id: 'ex-1', mood: 4 }],
      colonyStructures: [{ id: 'st-crate', name: 'Supply Crate', hp: 80, maxHp: 80 }],
    });
    extremeState = step.state;
    const br = step.report.triggeredBreaks[0];
    if (br) {
      extremeTriggered =
        br.breakId === 'berserk_rage' && br.severity === 'extreme' && br.violentHostility;
      const dmg = step.report.structureDamages[0];
      if (dmg && dmg.damageApplied === 80 && dmg.remainingHp === 0 && dmg.destroyed) {
        extremeDestroyedCrate = true;
      }
    }
  }
  check(extremeTriggered, 'Mood < 10 must trigger Extreme Berserk Rage with violentHostility');
  check(
    extremeDestroyedCrate,
    'Berserk Rage (95 HP damage) must destroy an 80 HP structure cleanly to 0 HP'
  );

  // 4e. Post-Break Catharsis (+25 mood for exact 2.5 days on clean recovery, 0 on forced restraint)
  // extremeState currently has Riven in Berserk Rage (1.5 days remaining)
  const midBreakStep = stepMoodMentalDaily(extremeState, {
    colonists: [{ id: 'ex-1', mood: 28 }],
    deltaDays: 1.0,
  });
  check(
    midBreakStep.state.colonists[0].activeBreak !== null &&
      midBreakStep.state.colonists[0].activeBreak!.remainingDays === 0.5 &&
      midBreakStep.state.colonists[0].catharsis === null,
    'Berserk Rage (1.5d) should still have 0.5d left after 1 day'
  );

  // Forced restraint branch -> NO Catharsis (zero freebies)
  const restrainedBranch = stepMoodMentalDaily(midBreakStep.state, {
    colonists: [{ id: 'ex-1', mood: 28, interruptedBreakByForce: true }],
    deltaDays: 0.5,
  });
  check(
    restrainedBranch.state.colonists[0].activeBreak === null &&
      restrainedBranch.state.colonists[0].catharsis === null &&
      restrainedBranch.report.interruptedBreaks.length === 1,
    'Restraining a colonist mid-break must end break WITHOUT granting Catharsis'
  );

  // Clean recovery branch -> Catharsis (+25 mood for 2.5 days) protects mood 28 -> 53!
  const recoveredBranch = stepMoodMentalDaily(midBreakStep.state, {
    colonists: [{ id: 'ex-1', mood: 28 }],
    deltaDays: 0.5,
  });
  const rivenRec = recoveredBranch.state.colonists[0];
  const rivenSum = recoveredBranch.report.colonistSummaries[0];
  check(
    recoveredBranch.report.recoveredWithCatharsis.length === 1 &&
      rivenRec.activeBreak === null &&
      rivenRec.catharsis !== null &&
      rivenRec.catharsis.moodBonus === 25 &&
      rivenRec.catharsis.remainingDays === 2.5 &&
      rivenSum.catharsisBonus === 25 &&
      rivenSum.effectiveMood === 53 &&
      rivenSum.breakRiskTier === 'stable',
    'Clean recovery must grant Catharsis (+25 mood for 2.5 days), lifting mood 28 -> 53 (stable)'
  );

  // Step 5 half-days (2.5 -> 2.0 -> 1.5 -> 1.0 -> 0.5 -> null)
  let cathState = recoveredBranch.state;
  const remainingTrace: number[] = [cathState.colonists[0].catharsis!.remainingDays];
  for (let i = 0; i < 5; i += 1) {
    const s = stepMoodMentalDaily(cathState, {
      colonists: [{ id: 'ex-1', mood: 50 }],
      deltaDays: 0.5,
    });
    cathState = s.state;
    remainingTrace.push(cathState.colonists[0].catharsis?.remainingDays ?? 0);
  }
  check(
    remainingTrace.join(',') === '2.5,2,1.5,1,0.5,0' && cathState.colonists[0].catharsis === null,
    `Catharsis must last exact 2.5 days (trace: ${remainingTrace.join(',')})`
  );

  // --------------------------------------------------------------------------
  // 5. All 6 Rare High-Mood Inspirations (mood >= 80, 4d) & Consumption
  // --------------------------------------------------------------------------

  // Mood 79 NEVER triggers an inspiration
  let below80 = createRimworldMoodMentalState({
    seed: 707,
    day: 1,
    colonists: [
      { id: 'u1', name: 'Lina' },
      { id: 'u2', name: 'Bram' },
      { id: 'u3', name: 'Dax' },
    ],
  });
  for (let d = 0; d < 20; d += 1) {
    const s = stepMoodMentalDaily(below80, {
      colonists: [
        { id: 'u1', mood: 79 },
        { id: 'u2', mood: 75 },
        { id: 'u3', mood: 79.5 },
      ],
    });
    below80 = s.state;
  }
  check(
    below80.totalInspirationsTriggered === 0,
    `Mood < 80 must trigger 0 inspirations (got ${below80.totalInspirationsTriggered})`
  );

  // Discover all 6 rare inspirations deterministically at mood >= 80
  const capturedStatesByInsp = new Map<InspirationId, { state: RimworldMoodMentalState; colonistId: string }>();
  let expirationVerified = false;

  for (let seed = 400; seed < 480 && capturedStatesByInsp.size < 6; seed += 1) {
    let st = createRimworldMoodMentalState({
      seed,
      day: 1,
      colonists: [
        { id: 'i1', name: 'Lina' },
        { id: 'i2', name: 'Bram' },
        { id: 'i3', name: 'Dax' },
        { id: 'i4', name: 'Mira' },
        { id: 'i5', name: 'Kael' },
        { id: 'i6', name: 'Nora' },
      ],
    });
    for (let d = 0; d < 12 && capturedStatesByInsp.size < 6; d += 1) {
      const step = stepMoodMentalDaily(st, {
        colonists: [
          { id: 'i1', mood: 92, skills: { crafting: 16 } },
          { id: 'i2', mood: 92, skills: { medical: 16 } },
          { id: 'i3', mood: 92, skills: { animals: 16 } },
          { id: 'i4', mood: 92 },
          { id: 'i5', mood: 92, skills: { shooting: 16 } },
          { id: 'i6', mood: 92, skills: { social: 16 } },
        ],
      });
      st = step.state;
      for (const trig of step.report.triggeredInspirations) {
        if (!capturedStatesByInsp.has(trig.inspirationId)) {
          capturedStatesByInsp.set(trig.inspirationId, {
            state: st,
            colonistId: trig.colonistId,
          });
        }
        check(
          trig.durationDays === 4,
          `Triggered inspiration ${trig.inspirationId} must last 4 days`
        );
      }
      if (!expirationVerified && step.report.expiredInspirations.length > 0) {
        expirationVerified = true;
      }
    }
  }

  for (const id of INSPIRATION_IDS) {
    check(
      capturedStatesByInsp.has(id),
      `High mood (>= 80) must deterministically trigger ${id}`
    );
  }
  check(expirationVerified, 'Unused inspirations must expire naturally after 4 days');

  // Verify exact 4-day expiration timeline on a captured inspiration
  const creCap = capturedStatesByInsp.get('inspired_creativity')!;
  let expTest = creCap.state;
  const expTrace: number[] = [
    expTest.colonists.find((c) => c.id === creCap.colonistId)!.inspiration!.remainingDays,
  ];
  for (let d = 0; d < 4; d += 1) {
    const s = stepMoodMentalDaily(expTest, {
      colonists: [{ id: creCap.colonistId, mood: 60 }],
    });
    expTest = s.state;
    expTrace.push(
      expTest.colonists.find((c) => c.id === creCap.colonistId)!.inspiration?.remainingDays ?? 0
    );
  }
  check(
    expTrace.join(',') === '4,3,2,1,0',
    `Inspiration must expire after exact 4 days (trace: ${expTrace.join(',')})`
  );

  // Consume #1: inspired_creativity (+2 quality tiers, capped at legendary, single-use)
  const mismatchTry = consumeColonistInspiration(creCap.state, {
    colonistId: creCap.colonistId,
    expectedInspiration: 'inspired_surgery',
  });
  check(
    !mismatchTry.result.ok && !mismatchTry.result.consumed && mismatchTry.result.stillActive,
    'Mismatched expectedInspiration must reject without consuming active inspiration'
  );

  const creConsumed = consumeColonistInspiration(creCap.state, {
    colonistId: creCap.colonistId,
    expectedInspiration: 'inspired_creativity',
    baseQualityTier: 'normal',
  });
  check(
    creConsumed.result.ok &&
      creConsumed.result.consumed &&
      creConsumed.result.craftedQualityBefore === 'normal' &&
      creConsumed.result.craftedQualityAfter === 'excellent' &&
      creConsumed.result.qualityTiersGained === 2,
    'Inspired Creativity must elevate Normal -> Excellent (+2 tiers) and consume single-use'
  );
  const creDoubleUse = consumeColonistInspiration(creConsumed.state, {
    colonistId: creCap.colonistId,
  });
  check(!creDoubleUse.result.ok, 'Consumed single-use Inspired Creativity cannot be reused');
  check(
    applyInspiredCreativityTier('masterwork').afterTier === 'legendary' &&
      applyInspiredCreativityTier('legendary').afterTier === 'legendary',
    'Inspired Creativity +2 quality tier boost must cap at Legendary'
  );

  // Consume #2: inspired_surgery (+30% surgical safety, capped at 98%, single-use)
  const surgCap = capturedStatesByInsp.get('inspired_surgery')!;
  const surgConsumed = consumeColonistInspiration(surgCap.state, {
    colonistId: surgCap.colonistId,
    expectedInspiration: 'inspired_surgery',
    baseSurgerySuccessChance: 0.60,
  });
  const surgCapTest = consumeColonistInspiration(surgCap.state, {
    colonistId: surgCap.colonistId,
    expectedInspiration: 'inspired_surgery',
    baseSurgerySuccessChance: 0.85,
  });
  check(
    surgConsumed.result.ok &&
      surgConsumed.result.consumed &&
      surgConsumed.result.surgerySuccessAfter === 0.90 &&
      surgCapTest.result.surgerySuccessAfter === INSPIRED_SURGERY_MAX_CHANCE,
    'Inspired Surgery must add +30% safety (0.60 -> 0.90) and cap at 98% (single-use)'
  );
  check(
    !consumeColonistInspiration(surgConsumed.state, { colonistId: surgCap.colonistId }).result.ok,
    'Consumed Inspired Surgery cannot be reused'
  );

  // Consume #3: inspired_taming (guaranteed tame boost, single-use)
  const tameCap = capturedStatesByInsp.get('inspired_taming')!;
  const tameConsumed = consumeColonistInspiration(tameCap.state, {
    colonistId: tameCap.colonistId,
    expectedInspiration: 'inspired_taming',
    baseTamingChance: 0.18,
  });
  check(
    tameConsumed.result.ok &&
      tameConsumed.result.consumed &&
      tameConsumed.result.tamingChanceAfter === 1.0,
    'Inspired Taming must boost taming chance to 100% and consume single-use'
  );
  check(
    !consumeColonistInspiration(tameConsumed.state, { colonistId: tameCap.colonistId }).result.ok,
    'Consumed Inspired Taming cannot be reused'
  );

  // Consume #4: go_frenzy (+35% move speed, duration mode unless forceConsume)
  const goCap = capturedStatesByInsp.get('go_frenzy')!;
  const goActive = consumeColonistInspiration(goCap.state, {
    colonistId: goCap.colonistId,
    expectedInspiration: 'go_frenzy',
  });
  check(
    goActive.result.ok &&
      !goActive.result.consumed &&
      goActive.result.stillActive &&
      goActive.result.moveSpeedBonusPct === 35,
    'Go Frenzy must grant +35% movement speed and stay active across its 4-day duration'
  );
  const goForced = consumeColonistInspiration(goActive.state, {
    colonistId: goCap.colonistId,
    forceConsume: true,
  });
  check(goForced.result.ok && goForced.result.consumed, 'Go Frenzy supports explicit forceConsume');

  // Consume #5: shoot_frenzy (+25% accuracy, duration mode unless forceConsume)
  const shootCap = capturedStatesByInsp.get('shoot_frenzy')!;
  const shootActive = consumeColonistInspiration(shootCap.state, {
    colonistId: shootCap.colonistId,
    expectedInspiration: 'shoot_frenzy',
  });
  check(
    shootActive.result.ok &&
      !shootActive.result.consumed &&
      shootActive.result.stillActive &&
      shootActive.result.accuracyBonusPct === 25,
    'Shoot Frenzy must grant +25% accuracy and stay active across its 4-day duration'
  );

  // Consume #6: inspired_trade (+12% fair margin + mathematical zero-arbitrage proof)
  const tradeCap = capturedStatesByInsp.get('inspired_trade')!;
  const tradeConsumed = consumeColonistInspiration(tradeCap.state, {
    colonistId: tradeCap.colonistId,
    expectedInspiration: 'inspired_trade',
    tradeBaseMarketValue: 100,
  });
  const q100 = tradeConsumed.result.tradeQuote!;
  check(
    tradeConsumed.result.ok &&
      tradeConsumed.result.consumed &&
      q100.effectiveBuyPrice < q100.standardBuyPrice &&
      q100.effectiveSellPrice > q100.standardSellPrice &&
      q100.effectiveBuyPrice > q100.effectiveSellPrice &&
      q100.zeroArbitrageVerified &&
      q100.netRoundTripDelta < 0,
    `Inspired Trade must improve fair buy/sell margin while keeping buy (${q100.effectiveBuyPrice}) > sell (${q100.effectiveSellPrice})`
  );
  check(
    !consumeColonistInspiration(tradeConsumed.state, { colonistId: tradeCap.colonistId }).result.ok,
    'Consumed Inspired Trade cannot be reused'
  );

  // Mathematical zero-arbitrage sweep across prices & adversarial tight spreads
  for (const val of [1, 5, 10, 50, 100, 500, 2500, 10000]) {
    const stdQuote = computeInspiredTradeQuote(val, { inspired: true });
    const advQuote = computeInspiredTradeQuote(val, {
      baseBuyMultiplier: 1.01,
      baseSellMultiplier: 0.99,
      inspired: true,
    });
    check(
      stdQuote.effectiveBuyPrice > stdQuote.effectiveSellPrice &&
        stdQuote.zeroArbitrageVerified &&
        advQuote.effectiveBuyPrice > advQuote.effectiveSellPrice &&
        advQuote.zeroArbitrageVerified &&
        advQuote.arbitrageClamped,
      `Zero-arbitrage clamp must hold for value=${val} (std ${stdQuote.effectiveBuyPrice}>${stdQuote.effectiveSellPrice}, adv ${advQuote.effectiveBuyPrice}>${advQuote.effectiveSellPrice})`
    );
  }

  // --------------------------------------------------------------------------
  // 6. Byte-for-Byte Deterministic Replay Parity
  // --------------------------------------------------------------------------
  const runDeterministicScenario = (): RimworldMoodMentalState => {
    let s = createRimworldMoodMentalState({
      seed: 9191,
      day: 1,
      colonists: [
        { id: 'c1', name: 'Lina', joyLevel: 50 },
        { id: 'c2', name: 'Bram', joyLevel: 40 },
        { id: 'c3', name: 'Dax', joyLevel: 30 },
      ],
      rooms: [
        { id: 'r1', name: 'Sunlit Mess', role: 'dining_room', area: 48, wealth: 3200, beauty: 5, cleanliness: 0.3 },
      ],
    });
    s = recordColonistJoyActivity(s, { colonistId: 'c1', joyKind: 'tavern_brew', durationHours: 1.5 }).state;
    s = recordColonistJoyActivity(s, { colonistId: 'c1', joyKind: 'cosmic_dream_dome', durationHours: 1.0 }).state;
    s = recordColonistJoyActivity(s, { colonistId: 'c2', joyKind: 'cerebral_chess', durationHours: 2.0 }).state;
    for (let d = 0; d < 6; d += 1) {
      s = stepMoodMentalDaily(s, {
        colonists: [
          { id: 'c1', mood: 91, skills: { crafting: 12 } },
          { id: 'c2', mood: 24 },
          { id: 'c3', mood: 8 },
        ],
        colonyMealsAvailable: 20,
        colonyStructures: [{ id: 'st1', name: 'Stone Wall', hp: 200, maxHp: 200 }],
      }).state;
    }
    return s;
  };
  const replayA = runDeterministicScenario();
  const replayB = runDeterministicScenario();
  check(
    JSON.stringify(replayA) === JSON.stringify(replayB),
    'Identical seeded runs must produce byte-for-byte identical state'
  );

  // --------------------------------------------------------------------------
  // 7. Compact Lossless Save (< 2.5 KB / 2560 B) & Recovery Safety
  // --------------------------------------------------------------------------
  let heavy = createRimworldMoodMentalState({
    seed: 6161,
    day: 1,
    colonists: [
      { id: 'c1', name: 'Lina', joyLevel: 82 },
      { id: 'c2', name: 'Bram', joyLevel: 64 },
      { id: 'c3', name: 'Dax', joyLevel: 48 },
      { id: 'c4', name: 'Mira', joyLevel: 76 },
      { id: 'c5', name: 'Orin', joyLevel: 55 },
      { id: 'c6', name: 'Tessa', joyLevel: 88 },
      { id: 'c7', name: 'Kael', joyLevel: 34 },
      { id: 'c8', name: 'Nora', joyLevel: 90 },
      { id: 'c9', name: 'Soren', joyLevel: 71 },
      { id: 'c10', name: 'Riven', joyLevel: 29 },
      { id: 'c11', name: 'Elena', joyLevel: 62 },
      { id: 'c12', name: 'Vex', joyLevel: 45 },
    ],
  });

  const sampleRooms = [
    { id: 'rm-bed', name: 'Cedar Quarters', role: 'bedroom' as const, area: 28, wealth: 1800, beauty: 3.5, cleanliness: 0.2 },
    { id: 'rm-din', name: 'Hearth Dining Hall', role: 'dining_room' as const, area: 56, wealth: 4600, beauty: 6.0, cleanliness: 0.3 },
    { id: 'rm-rec', name: 'Starlight Lounge', role: 'rec_room' as const, area: 64, wealth: 5200, beauty: 7.5, cleanliness: 0.4 },
    { id: 'rm-med', name: 'Sterile Medbay', role: 'hospital' as const, area: 40, wealth: 4200, beauty: 4.0, cleanliness: 0.6 },
    { id: 'rm-thr', name: 'Citadel Throne Room', role: 'throne_room' as const, area: 110, wealth: 16500, beauty: 12.0, cleanliness: 0.7 },
    { id: 'rm-fil', name: 'Muddy Workshop', role: 'dining_room' as const, area: 80, wealth: 6000, beauty: 5.0, cleanliness: -3.2 },
  ];
  for (const r of sampleRooms) {
    heavy = registerColonyRoom(heavy, r).state;
  }

  for (let i = 0; i < heavy.colonists.length; i += 1) {
    const cid = heavy.colonists[i].id;
    heavy = recordColonistJoyActivity(heavy, {
      colonistId: cid,
      joyKind: JOY_KINDS[i % JOY_KINDS.length],
      durationHours: 1.5,
    }).state;
    heavy = recordColonistJoyActivity(heavy, {
      colonistId: cid,
      joyKind: JOY_KINDS[(i + 2) % JOY_KINDS.length],
      durationHours: 1.0,
    }).state;
  }

  for (let d = 0; d < 8; d += 1) {
    heavy = stepMoodMentalDaily(heavy, {
      colonists: heavy.colonists.map((c, idx) => ({
        id: c.id,
        mood: idx < 3 ? 91 : idx < 6 ? 65 : idx < 9 ? 26 : idx < 11 ? 14 : 6,
      })),
      colonyMealsAvailable: 40,
      colonyStructures: [
        { id: 'w1', name: 'Timber Bench', hp: 140, maxHp: 140 },
        { id: 'w2', name: 'Marble Table', hp: 220, maxHp: 220 },
      ],
    }).state;
  }

  const heavySerialized = serializeMoodMentalForSave(heavy);
  const heavyBytes = getMoodMentalSaveBytes(heavy);
  check(
    heavyBytes < MOOD_MENTAL_SAVE_MAX_BYTES,
    `Heavy 12-colonist + 6-room save must be strictly < 2560 B (got ${heavyBytes} B)`
  );
  check(!/\bNaN\b|\bInfinity\b/.test(heavySerialized), 'Serialized save must contain 0 NaN/Infinity');

  const heavyRestored = deserializeMoodMentalFromSave(heavySerialized);
  check(
    JSON.stringify(heavyRestored) === JSON.stringify(heavy),
    'deserializeMoodMentalFromSave(serializeMoodMentalForSave(heavy)) must be 100% lossless'
  );

  const heavyRestoredObj = deserializeMoodMentalFromSave(JSON.parse(heavySerialized));
  check(
    JSON.stringify(heavyRestoredObj) === JSON.stringify(heavy),
    'deserializeMoodMentalFromSave must also accept parsed JSON object losslessly'
  );

  const corruptFallback = deserializeMoodMentalFromSave('{not valid json');
  check(
    corruptFallback.version === 1 && corruptFallback.day === 1 && corruptFallback.colonists.length === 0,
    'Corrupted save payload must gracefully recover to clean default state'
  );

  // Max-capacity 16-colonist + 8-room stress save must still stay strictly < 2560 B
  let maxCap = heavy;
  for (let i = 13; i <= 16; i += 1) {
    maxCap = recordColonistJoyActivity(maxCap, {
      colonistId: `c${i}`,
      colonistName: `Pioneer ${i}`,
      joyKind: JOY_KINDS[i % JOY_KINDS.length],
      durationHours: 2,
    }).state;
  }
  maxCap = registerColonyRoom(maxCap, {
    id: 'rm-7',
    name: 'North Barracks',
    role: 'bedroom',
    area: 42,
    wealth: 2200,
    beauty: 3,
    cleanliness: 0.1,
  }).state;
  maxCap = registerColonyRoom(maxCap, {
    id: 'rm-8',
    name: 'South Clinic',
    role: 'hospital',
    area: 36,
    wealth: 3500,
    beauty: 4,
    cleanliness: 0.5,
  }).state;
  const maxCapBytes = getMoodMentalSaveBytes(maxCap);
  check(
    maxCapBytes < MOOD_MENTAL_SAVE_MAX_BYTES,
    `Max-capacity 16-colonist + 8-room save must stay strictly < 2560 B (got ${maxCapBytes} B)`
  );

  // --------------------------------------------------------------------------
  // 8. Plain-English Telemetry Digest & Zero Raw snake_case Audit
  // --------------------------------------------------------------------------
  const digest = getMoodMentalDigest(heavy);
  check(
    digest.headline.includes('Colony Morale & Rooms') &&
      digest.bestRoomLabel !== null &&
      digest.bestRoomLabel.includes('Citadel Throne Room') &&
      digest.bestRoomLabel.includes('Unbelievably Impressive') &&
      digest.alerts.some((a) => a.includes('Muddy Workshop') && a.includes('filth')),
    'Plain-English telemetry digest accurately reports best room and filthy room alerts'
  );

  const allUserFacingStrings: string[] = [
    digest.headline,
    digest.joyVarietySummary,
    digest.roomQualitySummary,
    digest.mentalHealthSummary,
    digest.inspirationsSummary,
    ...(digest.bestRoomLabel ? [digest.bestRoomLabel] : []),
    ...digest.alerts,
    ...digest.colonistLines,
    ...digest.roomLines,
    ...digest.recentChronicle,
    ...JOY_KINDS.flatMap((k) => [
      JOY_KIND_CATALOG[k].label,
      JOY_KIND_CATALOG[k].description,
      ...JOY_KIND_CATALOG[k].linkedVenues,
    ]),
    ...ROOM_IMPRESSIVENESS_TIERS.map((t) => ROOM_IMPRESSIVENESS_CATALOG[t].label),
    ...ROOM_ROLES.map((r) => ROOM_ROLE_LABELS[r]),
    ...MENTAL_BREAK_IDS.flatMap((b) => [
      MENTAL_BREAK_CATALOG[b].label,
      MENTAL_BREAK_CATALOG[b].severityLabel,
      MENTAL_BREAK_CATALOG[b].description,
    ]),
    ...INSPIRATION_IDS.flatMap((i) => [
      INSPIRATION_CATALOG[i].label,
      INSPIRATION_CATALOG[i].description,
    ]),
    ...CRAFT_QUALITY_TIERS.map((q) => CRAFT_QUALITY_LABELS[q]),
    hugeFilthyAwful.summary,
    hugeCleaned.summary,
    creConsumed.result.summary,
    surgConsumed.result.summary,
    tameConsumed.result.summary,
    goActive.result.summary,
    shootActive.result.summary,
    tradeConsumed.result.summary,
  ];

  const snakeLeaks = allUserFacingStrings.filter((str) => SNAKE_CASE_REGEX.test(str));
  check(
    snakeLeaks.length === 0,
    `0 raw snake_case allowed in plain-English labels & digest (leaked: ${snakeLeaks.slice(0, 3).join(' | ')})`
  );

  const sanitized = sanitizePlainEnglishLabel('cosmic_dream_dome_lounge', 'Lounge');
  check(
    sanitized === 'cosmic dream dome lounge' && !SNAKE_CASE_REGEX.test(sanitized),
    `sanitizePlainEnglishLabel must strip underscores cleanly (got "${sanitized}")`
  );

  // --------------------------------------------------------------------------
  // 9. Static Determinism Audit (0 Math.random())
  // --------------------------------------------------------------------------
  const srcPath = path.resolve(process.cwd(), 'src/game/systems/rimworldMoodMental.ts');
  const srcText = fs.readFileSync(srcPath, 'utf8');
  check(
    !/Math\.random\b/.test(srcText),
    'Static audit: 0 Math.random() allowed in src/game/systems/rimworldMoodMental.ts'
  );

  const passed = failures.length === 0;
  const summary = passed
    ? `${assertions} assertions passed (7 joy kinds 1.0x->0.15x tolerance & -8%/d decay, 7 room impressiveness tiers + filth damping & 5 room role buffs, 3-tier 7 mental breaks + real meal/HP/insult impacts + Catharsis +25/2.5d, 6 rare mood>=80 inspirations + single-use & zero-arbitrage trade clamp, lossless save ${heavyBytes}B / max-cap ${maxCapBytes}B < 2.5KB, 0 Math.random, 0 raw snake_case)`
    : `${failures.length}/${assertions} assertions failed: ${failures.slice(0, 5).join(' | ')}`;

  return { passed, assertions, summary };
}

if (typeof process !== 'undefined' && process.argv[1]?.includes('wave61RimworldMoodMental')) {
  runWave61RimworldMoodMentalTests()
    .then((res) => {
      console.log(`${res.passed ? 'PASS' : 'FAIL'} [wave61RimworldMoodMental]: ${res.summary}`);
      if (!res.passed) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
