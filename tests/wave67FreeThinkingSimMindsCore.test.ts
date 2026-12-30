import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_FREE_SIM_MINDS_SEED,
  DEFAULT_LEADER_RESERVE_FLOORS,
  FREE_SIM_MINDS_COMPACT_MAX_BYTES,
  FREE_SIM_MINDS_RICH_MAX_BYTES,
  MAX_ACTIVE_PROPOSALS,
  MAX_COLONIST_ID_LEN,
  MAX_FULFILLMENT_MOOD_BONUS,
  MAX_RESTLESS_MOOD_PENALTY,
  MAX_RESTLESS_WORK_PENALTY,
  MAX_TRACKED_SIM_MINDS,
  MIN_FULFILLMENT_MOOD_BONUS,
  MIN_RESTLESS_MOOD_PENALTY,
  PROPOSAL_APPROVE_PROGRESS_BONUS,
  PROPOSAL_OPPOSER_MOOD_PENALTY,
  PROPOSAL_SUPPORTER_MOOD_BONUS,
  PROPOSAL_VETO_FRUSTRATION_PENALTY,
  PROPOSAL_VETO_TENSION_RISE,
  SIM_CAREER_STAGE_LABELS,
  SIM_CAREER_STAGES,
  SIM_CIVIC_FACTION_CATALOG,
  SIM_CIVIC_FACTION_IDS,
  SIM_COLONY_ERA_LABELS,
  SIM_COLONY_ERAS,
  SIM_DEBATE_STANCE_LABELS,
  SIM_DEBATE_STANCES,
  SIM_LIFE_GOAL_CATALOG,
  SIM_LIFE_GOAL_IDS,
  SIM_PROPOSAL_CATALOG,
  SIM_PROPOSAL_KINDS,
  SIM_PROPOSAL_STATUS_LABELS,
  SIM_PROPOSAL_STATUSES,
  UNMET_AMBITION_DRIFT_DAYS,
  assignOrEvolveColonistLifeGoal,
  computeCareerStageFromProgress,
  createFreeThinkingSimMindsState,
  deliberateProposalAmongSims,
  deriveColonistCivicFaction,
  deserializeFreeThinkingSimMindsFromSave,
  deterministicUnitFloat,
  evaluateColonistAmbitionModifiers,
  generateAutonomousSimProposal,
  getCivicFactionBreakdown,
  getFreeThinkingSimMindsDigest,
  getFreeThinkingSimMindsSaveBytes,
  resolveSimProposalAutonomously,
  sanitizeId,
  sanitizePlainEnglishLabel,
  serializeFreeThinkingSimMindsForSave,
  stepFreeThinkingSimMindsDaily,
  type FreeThinkingSimMindsState,
  type SimColonyTreasury,
  type SimLifeGoalId,
} from '../src/game/systems/freeThinkingSimMinds';

const SNAKE_CASE_REGEX = /\b[a-z]+_[a-z0-9_]+\b/;

function makeUid32(tag: string, index: number): string {
  const num = String(index).padStart(4, '0');
  return `col_1767054829_${tag}_${num}`.slice(0, 32).padEnd(32, 'a');
}

export function runWave67FreeThinkingSimMindsCoreTests(): {
  passed: boolean;
  assertions: number;
  summary: string;
} {
  let assertions = 0;
  const failures: string[] = [];
  let richBytes8 = 0;
  let compactBytes8 = 0;
  let richBytesMaxCap = 0;
  let compactBytesMaxCap = 0;

  const check = (cond: boolean, message: string): void => {
    assertions += 1;
    if (!cond) {
      failures.push(message);
    }
  };

  // Poison Math.random across the entire test run to prove 100% deterministic execution
  const originalRandom = Math.random;
  Math.random = () => {
    throw new Error('Forbidden Math.random() called inside deterministic Free-Thinking Sim Minds core');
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
    check(SIM_LIFE_GOAL_IDS.length === 8, `Expected 8 life ambitions, got ${SIM_LIFE_GOAL_IDS.length}`);
    check(SIM_CAREER_STAGES.length === 4, `Expected 4 career stages, got ${SIM_CAREER_STAGES.length}`);
    check(SIM_CIVIC_FACTION_IDS.length === 4, `Expected 4 emergent civic factions, got ${SIM_CIVIC_FACTION_IDS.length}`);
    check(SIM_PROPOSAL_KINDS.length === 8, `Expected 8 concrete proposals, got ${SIM_PROPOSAL_KINDS.length}`);
    check(SIM_COLONY_ERAS.length === 4, `Expected 4 colony eras, got ${SIM_COLONY_ERAS.length}`);
    check(SIM_DEBATE_STANCES.length === 3, `Expected 3 debate stances, got ${SIM_DEBATE_STANCES.length}`);
    check(SIM_PROPOSAL_STATUSES.length === 5, `Expected 5 proposal statuses, got ${SIM_PROPOSAL_STATUSES.length}`);
    check(MAX_COLONIST_ID_LEN === 32, `MAX_COLONIST_ID_LEN must be 32, got ${MAX_COLONIST_ID_LEN}`);
    check(FREE_SIM_MINDS_RICH_MAX_BYTES === 2500, `Rich save cap must be 2500 B, got ${FREE_SIM_MINDS_RICH_MAX_BYTES}`);
    check(FREE_SIM_MINDS_COMPACT_MAX_BYTES === 850, `Compact save cap must be 850 B, got ${FREE_SIM_MINDS_COMPACT_MAX_BYTES}`);
    check(UNMET_AMBITION_DRIFT_DAYS === 6, `Restless drift threshold must be 6 days, got ${UNMET_AMBITION_DRIFT_DAYS}`);
    check(MIN_FULFILLMENT_MOOD_BONUS === 2 && MAX_FULFILLMENT_MOOD_BONUS === 8, 'Fulfillment mood bonus bounds must be +2..+8');
    check(MIN_RESTLESS_MOOD_PENALTY === -2 && MAX_RESTLESS_MOOD_PENALTY === -6, 'Restless mood penalty bounds must be -2..-6');
    check(PROPOSAL_APPROVE_PROGRESS_BONUS === 12, 'Proposal approval progress bonus must be +12');
    check(PROPOSAL_SUPPORTER_MOOD_BONUS === 3, 'Proposal supporter mood bonus must be +3');
    check(PROPOSAL_OPPOSER_MOOD_PENALTY === -2, 'Proposal opposer mood penalty must be -2');
    check(PROPOSAL_VETO_FRUSTRATION_PENALTY === -4, 'Proposal veto proposer frustration penalty must be -4');
    check(PROPOSAL_VETO_TENSION_RISE === 5, 'Proposal veto faction tension rise must be +5');

    const expectedGoals: SimLifeGoalId[] = [
      'master_architect',
      'grand_artisan',
      'imperial_diplomat',
      'biotech_pioneer',
      'void_scholar',
      'frontier_marshal',
      'dynasty_founder',
      'star_voyager',
    ];
    for (const gid of expectedGoals) {
      const spec = SIM_LIFE_GOAL_CATALOG[gid];
      check(
        Boolean(spec) && spec.id === gid && spec.label.length > 3 && spec.description.length > 15,
        `Life goal catalog entry for ${gid} must have non-empty label & description`
      );
      check(
        Boolean(
          spec.stageTitles.aspirant &&
            spec.stageTitles.practitioner &&
            spec.stageTitles.luminary &&
            spec.stageTitles.fulfilled &&
            spec.favoriteProposals.length >= 3
        ),
        `Life goal ${gid} must define all 4 stage titles and >= 3 favorite proposals`
      );
    }

    for (const fid of SIM_CIVIC_FACTION_IDS) {
      const fac = SIM_CIVIC_FACTION_CATALOG[fid];
      check(
        fac.id === fid &&
          fac.label.length > 3 &&
          fac.motto.length > 10 &&
          SIM_CIVIC_FACTION_CATALOG[fac.ally].ally === fid &&
          SIM_CIVIC_FACTION_CATALOG[fac.rival].rival === fid,
        `Civic faction ${fid} must have symmetric ally/rival relations and plain-English motto`
      );
    }

    for (const kind of SIM_PROPOSAL_KINDS) {
      const p = SIM_PROPOSAL_CATALOG[kind];
      const totalCost = p.cost.silver + p.cost.wood + p.cost.steel + p.cost.component;
      check(
        p.cost.silver > 0 && totalCost > 100 && p.cost.wood >= 0 && p.cost.steel >= 0 && p.cost.component >= 0,
        `Proposal ${kind} must have strictly positive cost-honest resource requirements (zero freebies)`
      );
      check(
        SIM_COLONY_ERAS.includes(p.era) && p.benefitSummary.length > 15 && p.sponsorGoals.length >= 3,
        `Proposal ${kind} must specify valid era, benefitSummary & sponsor goals`
      );
    }

    // Career stage threshold exact checks
    check(computeCareerStageFromProgress(-5) === 'aspirant', 'Negative progress clamps to aspirant');
    check(computeCareerStageFromProgress(0) === 'aspirant', '0% progress must be aspirant');
    check(computeCareerStageFromProgress(29.99) === 'aspirant', '29.99% progress must be aspirant');
    check(computeCareerStageFromProgress(30) === 'practitioner', '30% progress must be practitioner');
    check(computeCareerStageFromProgress(64.99) === 'practitioner', '64.99% progress must be practitioner');
    check(computeCareerStageFromProgress(65) === 'luminary', '65% progress must be luminary');
    check(computeCareerStageFromProgress(99.99) === 'luminary', '99.99% progress must be luminary');
    check(computeCareerStageFromProgress(100) === 'fulfilled', '100% progress must be fulfilled');
    check(computeCareerStageFromProgress(150) === 'fulfilled', 'Over-100% progress clamps to fulfilled');

    // ========================================================================
    // 2. All 8 Life Goals Deterministic Trait/Skill Assignment & 32-Char IDs
    // ========================================================================
    const ids32 = {
      architect: makeUid32('archt', 1),
      artisan: makeUid32('artis', 2),
      diplomat: makeUid32('diplo', 3),
      biotech: makeUid32('biote', 4),
      scholar: makeUid32('voids', 5),
      marshal: makeUid32('marsh', 6),
      dynasty: makeUid32('dynas', 7),
      voyager: makeUid32('voyag', 8),
    };
    check(
      Object.values(ids32).every((id) => id.length === 32),
      'All 8 test colonist IDs must be full 32-char uid("col") strings'
    );

    const baseState = createFreeThinkingSimMindsState({ seed: 6703, day: 1 });
    let state: FreeThinkingSimMindsState = baseState;

    const r1 = assignOrEvolveColonistLifeGoal(state, {
      id: ids32.architect,
      name: 'Bram Stone',
      trait: 'Industrious',
      skills: { construction: 14, mining: 10 },
      roles: { builder: true },
      ideologyMemes: ['tunneler'],
    });
    state = r1.state;
    check(
      r1.created && r1.mind?.id === ids32.architect && r1.mind.lifeGoalId === 'master_architect' && r1.mind.civicFaction === 'expansionists',
      `Architect profile must deterministically assign master_architect + expansionists (got ${r1.mind?.lifeGoalId}/${r1.mind?.civicFaction})`
    );
    check(baseState.minds.length === 0, 'assignOrEvolveColonistLifeGoal must be pure and never mutate input state');

    const r2 = assignOrEvolveColonistLifeGoal(state, {
      id: ids32.artisan,
      name: 'Kira Forge',
      trait: 'Loner',
      skills: { crafting: 14, artistic: 11, construction: 7 },
      ideologyMemes: ['high_life'],
    });
    state = r2.state;
    check(
      r2.created && r2.mind?.lifeGoalId === 'grand_artisan' && r2.mind.civicFaction === 'traditionalists',
      `Artisan profile must assign grand_artisan + traditionalists (got ${r2.mind?.lifeGoalId}/${r2.mind?.civicFaction})`
    );

    const r3 = assignOrEvolveColonistLifeGoal(state, {
      id: ids32.diplomat,
      name: 'Elena Vance',
      trait: 'Socialite',
      skills: { social: 13, intellectual: 8 },
      nobleTitle: 'praetor',
      isMayor: true,
    });
    state = r3.state;
    check(
      r3.created && r3.mind?.lifeGoalId === 'imperial_diplomat' && r3.mind.civicFaction === 'traditionalists',
      `Diplomat profile must assign imperial_diplomat + traditionalists (got ${r3.mind?.lifeGoalId}/${r3.mind?.civicFaction})`
    );

    const r4 = assignOrEvolveColonistLifeGoal(state, {
      id: ids32.biotech,
      name: 'Mira Chen',
      trait: 'Industrious',
      skills: { medical: 13, intellectual: 11 },
      isMechanitor: true,
      hasBionic: true,
      ideologyMemes: ['transhumanist'],
    });
    state = r4.state;
    check(
      r4.created && r4.mind?.lifeGoalId === 'biotech_pioneer' && r4.mind.civicFaction === 'progressivists',
      `Biotech profile must assign biotech_pioneer + progressivists (got ${r4.mind?.lifeGoalId}/${r4.mind?.civicFaction})`
    );

    const r5 = assignOrEvolveColonistLifeGoal(state, {
      id: ids32.scholar,
      name: 'Sora Vex',
      trait: 'Night Owl',
      skills: { intellectual: 15, medical: 5 },
      roles: { researcher: true },
      ideologyMemes: ['void_worship'],
    });
    state = r5.state;
    check(
      r5.created && r5.mind?.lifeGoalId === 'void_scholar' && r5.mind.civicFaction === 'progressivists',
      `Void scholar profile must assign void_scholar + progressivists (got ${r5.mind?.lifeGoalId}/${r5.mind?.civicFaction})`
    );

    const r6 = assignOrEvolveColonistLifeGoal(state, {
      id: ids32.marshal,
      name: 'Ronan Hale',
      trait: 'Brave',
      skills: { shooting: 14, melee: 11 },
      combatRole: 'vanguard',
      ideologyMemes: ['raider'],
    });
    state = r6.state;
    check(
      r6.created && r6.mind?.lifeGoalId === 'frontier_marshal' && r6.mind.civicFaction === 'guardians',
      `Marshal profile must assign frontier_marshal + guardians (got ${r6.mind?.lifeGoalId}/${r6.mind?.civicFaction})`
    );

    const r7 = assignOrEvolveColonistLifeGoal(state, {
      id: ids32.dynasty,
      name: 'Nora Lin',
      trait: 'Kind',
      skills: { growing: 13, cooking: 11, medical: 6 },
      married: true,
      childrenCount: 2,
      ideologyMemes: ['collectivist', 'tree_connection'],
    });
    state = r7.state;
    check(
      r7.created && r7.mind?.lifeGoalId === 'dynasty_founder' && r7.mind.civicFaction === 'traditionalists',
      `Dynasty profile must assign dynasty_founder + traditionalists (got ${r7.mind?.lifeGoalId}/${r7.mind?.civicFaction})`
    );

    const r8 = assignOrEvolveColonistLifeGoal(state, {
      id: ids32.voyager,
      name: 'Darius Cole',
      trait: 'Fast Walker',
      skills: { intellectual: 12, shooting: 10, construction: 9 },
      hasStarshipExp: true,
    });
    state = r8.state;
    check(
      r8.created && r8.mind?.lifeGoalId === 'star_voyager' && r8.mind.civicFaction === 'expansionists',
      `Star voyager profile must assign star_voyager + expansionists (got ${r8.mind?.lifeGoalId}/${r8.mind?.civicFaction})`
    );

    collectText(r1.summary, r2.summary, r3.summary, r4.summary, r5.summary, r6.summary, r7.summary, r8.summary);

    const assignedGoalSet = new Set(state.minds.map((m) => m.lifeGoalId));
    check(assignedGoalSet.size === 8, `All 8 distinct life goals must be represented across the colony (got ${assignedGoalSet.size})`);

    // Empty colonist ID guard & preferredGoalId override & snake_case name sanitization
    const emptyIdRes = assignOrEvolveColonistLifeGoal(state, { id: '   ', name: 'Ghost' });
    check(!emptyIdRes.created && emptyIdRes.mind === null, 'Blank colonist ID must be rejected cleanly');

    const snakeNameTest = assignOrEvolveColonistLifeGoal(createFreeThinkingSimMindsState(), {
      id: makeUid32('snake', 99),
      name: 'vera_bright_star',
      preferredGoalId: 'void_scholar',
    });
    check(
      snakeNameTest.created &&
        snakeNameTest.mind?.name === 'Vera Bright Star' &&
        snakeNameTest.mind.lifeGoalId === 'void_scholar' &&
        !SNAKE_CASE_REGEX.test(snakeNameTest.summary),
      `Colonist display names must sanitize snake_case to plain English (got "${snakeNameTest.mind?.name}")`
    );

    // ========================================================================
    // 3. 4 Career Stages Progression, Fulfillment Joy (+2..+8) & Restless Drift (-2..-6)
    // ========================================================================
    let careerState = state;
    const aspMind = careerState.minds.find((m) => m.id === ids32.biotech)!;
    check(aspMind.stage === 'aspirant', 'New colonist starts at aspirant stage');
    check(
      aspMind.ambitionMoodModifier >= MIN_FULFILLMENT_MOOD_BONUS && aspMind.ambitionMoodModifier <= 3,
      `Fresh aspirant must start with +2..+3 inspiration joy (got ${aspMind.ambitionMoodModifier})`
    );
    check(aspMind.ambitionWorkModifier === 0.04, `Fresh aspirant work bonus must be +4% (got ${aspMind.ambitionWorkModifier})`);

    // Advance Aspirant -> Practitioner (34%)
    const evPrac = assignOrEvolveColonistLifeGoal(careerState, {
      id: ids32.biotech,
      name: 'Mira Chen',
      progressDelta: 34,
    });
    careerState = evPrac.state;
    check(
      evPrac.evolved && evPrac.stageChanged && evPrac.previousStage === 'aspirant' && evPrac.newStage === 'practitioner',
      `Advancing to 34% must promote aspirant -> practitioner (got ${evPrac.newStage})`
    );
    check(
      evPrac.mind!.ambitionMoodModifier >= 4 && evPrac.mind!.ambitionMoodModifier <= 5 && evPrac.mind!.ambitionWorkModifier === 0.07,
      `Practitioner stage must grant +4..+5 mood & +7% work (got ${evPrac.mind?.ambitionMoodModifier}/${evPrac.mind?.ambitionWorkModifier})`
    );

    // Advance Practitioner -> Luminary (72%)
    const evLum = assignOrEvolveColonistLifeGoal(careerState, {
      id: ids32.biotech,
      name: 'Mira Chen',
      progressDelta: 38,
    });
    careerState = evLum.state;
    check(
      evLum.stageChanged && evLum.previousStage === 'practitioner' && evLum.newStage === 'luminary',
      `Advancing to 72% must promote practitioner -> luminary (got ${evLum.newStage})`
    );
    check(
      evLum.mind!.ambitionMoodModifier >= 6 && evLum.mind!.ambitionMoodModifier <= 7 && evLum.mind!.ambitionWorkModifier === 0.1,
      `Luminary stage must grant +6..+7 mood & +10% work (got ${evLum.mind?.ambitionMoodModifier}/${evLum.mind?.ambitionWorkModifier})`
    );

    // Advance Luminary -> Fulfilled (100%)
    const evFul = assignOrEvolveColonistLifeGoal(careerState, {
      id: ids32.biotech,
      name: 'Mira Chen',
      progressDelta: 40,
    });
    careerState = evFul.state;
    check(
      evFul.stageChanged && evFul.newStage === 'fulfilled' && evFul.mind!.progress === 100 && careerState.totalAmbitionsFulfilled === 1,
      'Fulfilled ambition must clamp progress at 100% and increment totalAmbitionsFulfilled'
    );
    check(
      evFul.mind!.ambitionMoodModifier === MAX_FULFILLMENT_MOOD_BONUS && evFul.mind!.ambitionWorkModifier === 0.14,
      `Fulfilled ambition must grant +8 mood & +14% work (got ${evFul.mind?.ambitionMoodModifier}/${evFul.mind?.ambitionWorkModifier})`
    );
    collectText(evPrac.summary, evLum.summary, evFul.summary);

    // Restless ambition drift after 6+ unmet days vs fulfilled immunity
    let driftState = careerState;
    for (let d = 1; d <= 5; d += 1) {
      driftState = stepFreeThinkingSimMindsDaily(driftState, { days: 1 }).state;
    }
    const architectDay5 = driftState.minds.find((m) => m.id === ids32.architect)!;
    check(
      architectDay5.unmetDays === 5 && architectDay5.ambitionMoodModifier === 0 && architectDay5.ambitionWorkModifier === 0,
      `After 5 unmet days (< 6), aspirant should wait neutrally without restless penalty (got unmet=${architectDay5.unmetDays}, mood=${architectDay5.ambitionMoodModifier})`
    );

    // Day 6 unmet triggers restless drift (-2 mood, -0.04 work)
    const stepDay6 = stepFreeThinkingSimMindsDaily(driftState, { days: 1 });
    driftState = stepDay6.state;
    const architectDay6 = driftState.minds.find((m) => m.id === ids32.architect)!;
    const fulfilledDay6 = driftState.minds.find((m) => m.id === ids32.biotech)!;
    check(
      architectDay6.unmetDays === 6 && architectDay6.ambitionMoodModifier === -2 && architectDay6.ambitionWorkModifier === -0.04,
      `At 6 unmet days, restless drift must activate (-2 mood, -4% work; got ${architectDay6.ambitionMoodModifier}/${architectDay6.ambitionWorkModifier})`
    );
    check(
      stepDay6.report.restlessColonistIds.includes(ids32.architect),
      'Daily step report must list restless colonist 32-char ID'
    );
    check(
      fulfilledDay6.unmetDays === 0 && fulfilledDay6.ambitionMoodModifier === 8 && !stepDay6.report.restlessColonistIds.includes(ids32.biotech),
      'Fulfilled colonist must never suffer restless drift and keeps +8 fulfillment joy'
    );

    // Push to 20 unmet days -> strictly bounded at -6 mood and -10% work
    const stepDay20 = stepFreeThinkingSimMindsDaily(driftState, { days: 14 });
    driftState = stepDay20.state;
    const architectDay20 = driftState.minds.find((m) => m.id === ids32.architect)!;
    check(
      architectDay20.unmetDays === 20 &&
        architectDay20.ambitionMoodModifier === MAX_RESTLESS_MOOD_PENALTY &&
        architectDay20.ambitionWorkModifier === MAX_RESTLESS_WORK_PENALTY,
      `Extreme starvation must stay bounded at -6 mood and -10% work (got ${architectDay20.ambitionMoodModifier}/${architectDay20.ambitionWorkModifier})`
    );

    // Evaluate intermediate restless depths explicitly
    const mod8 = evaluateColonistAmbitionModifiers({ progress: 20, unmetDays: 8 });
    const mod10 = evaluateColonistAmbitionModifiers({ progress: 40, unmetDays: 10 });
    const mod12 = evaluateColonistAmbitionModifiers({ progress: 75, unmetDays: 12 });
    check(mod8.moodModifier === -3 && mod8.isRestless, `8 unmet days must yield -3 mood (got ${mod8.moodModifier})`);
    check(mod10.moodModifier === -4 && mod10.isRestless, `10 unmet days must yield -4 mood (got ${mod10.moodModifier})`);
    check(mod12.moodModifier === -5 && mod12.isRestless, `12 unmet days must yield -5 mood (got ${mod12.moodModifier})`);

    // Performing goal action clears restlessness immediately and restores positive joy
    const recovered = assignOrEvolveColonistLifeGoal(driftState, {
      id: ids32.architect,
      name: 'Bram Stone',
      goalActionPerformed: true,
      skills: { construction: 14 },
    });
    check(
      recovered.mind!.unmetDays === 0 &&
        recovered.mind!.progress >= 10 &&
        recovered.mind!.ambitionMoodModifier >= MIN_FULFILLMENT_MOOD_BONUS &&
        recovered.mind!.ambitionWorkModifier > 0,
      'Resuming goal progress must clear restless drift immediately and restore positive fulfillment joy'
    );

    // Selective daily step via activeGoalColonistIds & progressByColonistId
    const selectiveStep = stepFreeThinkingSimMindsDaily(state, {
      days: 1,
      activeGoalColonistIds: [ids32.marshal],
      progressByColonistId: { [ids32.architect]: 32 },
    });
    const selArch = selectiveStep.state.minds.find((m) => m.id === ids32.architect)!;
    const selMar = selectiveStep.state.minds.find((m) => m.id === ids32.marshal)!;
    const selArt = selectiveStep.state.minds.find((m) => m.id === ids32.artisan)!;
    check(
      selArch.stage === 'practitioner' &&
        selectiveStep.report.stageAdvancements.some((a) => a.colonistId === ids32.architect) &&
        selMar.progress === 6 &&
        selMar.unmetDays === 0 &&
        selArt.unmetDays === 1,
      'stepFreeThinkingSimMindsDaily must advance active/explicit colonists and increment unmetDays for idle ones'
    );

    // ========================================================================
    // 4. 4 Organic Civic Factions & Dynamic Ideology/Role Allegiance Shifts
    // ========================================================================
    const breakdown = getCivicFactionBreakdown(state);
    check(breakdown.length === 4, 'Faction breakdown must list all 4 organic factions');
    check(
      breakdown.every((b) => b.memberCount >= 1),
      `All 4 organic factions must have at least 1 settler in our 8-colonist colony (${breakdown.map((b) => `${b.faction}:${b.memberCount}`).join(', ')})`
    );
    const totalShare = Math.round(breakdown.reduce((sum, b) => sum + b.sharePct, 0));
    check(totalShare === 100, `Civic faction share percentages must sum to 100% (got ${totalShare}%)`);
    check(
      breakdown.every((b) => b.memberIds.every((id) => id.length === 32)),
      'Faction breakdown must retain full 32-char colonist IDs'
    );

    // Organic shift 1: master_architect adopts flesh_purity + Baron noble title -> traditionalists
    const shiftTrad = assignOrEvolveColonistLifeGoal(state, {
      id: ids32.architect,
      name: 'Bram Stone',
      ideologyMemes: ['flesh_purity'],
      nobleTitle: 'baron',
    });
    check(
      shiftTrad.factionChanged && shiftTrad.mind?.civicFaction === 'traditionalists',
      `Master Architect with flesh_purity + Baron title must organically shift to traditionalists (got ${shiftTrad.mind?.civicFaction})`
    );

    // Organic shift 2: biotech_pioneer becomes frontline vanguard + raider -> guardians
    const shiftedGuard = deriveColonistCivicFaction({
      lifeGoalId: 'biotech_pioneer',
      ideologyMemes: ['raider'],
      combatRole: 'vanguard',
      trait: 'Brave',
      colonistId: ids32.biotech,
    });
    check(
      shiftedGuard === 'guardians',
      `Vanguard + Raider + Brave combat profile must tilt civic faction to guardians (got ${shiftedGuard})`
    );

    // Organic shift 3: master_architect becomes Mechanitor + transhumanist -> progressivists
    const shiftedProg = deriveColonistCivicFaction({
      lifeGoalId: 'master_architect',
      ideologyMemes: ['transhumanist'],
      isMechanitor: true,
      hasBionic: true,
      colonistId: ids32.architect,
    });
    check(
      shiftedProg === 'progressivists',
      `Mechanitor + Transhumanist + Bionic must shift civic faction to progressivists (got ${shiftedProg})`
    );
    collectText(shiftTrad.summary);

    // ========================================================================
    // 5. Autonomous Proposal Generation Across All 4 Colony Eras
    // ========================================================================
    const propHydroRes = generateAutonomousSimProposal(state, {
      day: 8,
      era: 'frontier',
      season: 'winter',
      foodDaysRemaining: 3,
      proposerId: ids32.biotech, // Mira Chen
    });
    check(propHydroRes.created && propHydroRes.proposal !== null, 'Winter proposal generation must succeed');
    check(
      propHydroRes.proposal!.kind === 'expand_hydroponics_wing' && propHydroRes.proposal!.proposerId === ids32.biotech,
      `Winter food crunch must generate Expand Hydroponics Wing by Mira (got ${propHydroRes.proposal?.kind})`
    );
    check(
      propHydroRes.proposal!.motivation.includes('Mira') &&
        propHydroRes.proposal!.motivation.includes('Hydroponics') &&
        propHydroRes.proposal!.motivation.includes('winter frost'),
      `Hydroponics winter motivation must cite Mira and winter frost (got "${propHydroRes.proposal?.motivation}")`
    );
    check(
      propHydroRes.proposal!.cost.silver === 120 &&
        propHydroRes.proposal!.cost.wood === 45 &&
        propHydroRes.proposal!.cost.steel === 60 &&
        propHydroRes.proposal!.cost.component === 2 &&
        propHydroRes.proposal!.urgency >= 85,
      'Hydroponics proposal must carry exact honest costs and elevated winter urgency'
    );
    collectText(propHydroRes.summary, propHydroRes.proposal?.motivation, propHydroRes.proposal?.title);

    // Frontier era high threat -> Reinforce Bastion Defenses
    const propDefRes = generateAutonomousSimProposal(propHydroRes.state, {
      day: 9,
      era: 'frontier',
      threatLevel: 85,
      proposerId: ids32.marshal,
    });
    check(
      propDefRes.created &&
        propDefRes.proposal?.kind === 'reinforce_bastion_defenses' &&
        propDefRes.proposal.cost.steel === 90 &&
        propDefRes.proposal.urgency >= 85,
      `High threat must generate Reinforce Bastion Defenses (got ${propDefRes.proposal?.kind})`
    );

    // Frontier era low mood + elevated tension -> Host Lantern Festival
    const tenseState = { ...propDefRes.state, factionTension: 55 };
    const propFestRes = generateAutonomousSimProposal(tenseState, {
      day: 10,
      era: 'frontier',
      colonyMoodAvg: 44,
      proposerId: ids32.diplomat,
    });
    check(
      propFestRes.created && propFestRes.proposal?.kind === 'host_lantern_festival' && propFestRes.proposal.cost.silver === 110,
      `Low mood & tension with Diplomat must generate Host Lantern Festival (got ${propFestRes.proposal?.kind})`
    );

    // Industrial era with children -> Fund Schoolhouse Expansion
    const propSchoolRes = generateAutonomousSimProposal(propFestRes.state, {
      day: 14,
      era: 'industrial',
      childrenCount: 3,
      proposerId: ids32.dynasty,
    });
    check(
      propSchoolRes.created && propSchoolRes.proposal?.kind === 'fund_schoolhouse_expansion' && propSchoolRes.proposal.cost.wood === 70,
      `Industrial era with children must generate Fund Schoolhouse Expansion (got ${propSchoolRes.proposal?.kind})`
    );

    // MAX_ACTIVE_PROPOSALS = 4 cap guard & duplicate active kind guard & empty roster guard
    const propFifthBlocked = generateAutonomousSimProposal(propSchoolRes.state, {
      day: 15,
      era: 'cosmic',
      preferredKind: 'build_dyson_collector',
    });
    check(!propFifthBlocked.created && propFifthBlocked.proposal === null, `Active proposal docket must cap strictly at ${MAX_ACTIVE_PROPOSALS}`);

    const propDupBlocked = generateAutonomousSimProposal(propHydroRes.state, {
      day: 9,
      era: 'frontier',
      preferredKind: 'expand_hydroponics_wing',
    });
    check(!propDupBlocked.created && propDupBlocked.proposal === null, 'Duplicate active proposal of the same project kind must be blocked');

    const propEmptyRoster = generateAutonomousSimProposal(createFreeThinkingSimMindsState(), { era: 'frontier' });
    check(!propEmptyRoster.created && propEmptyRoster.proposal === null, 'Empty colonist roster cannot generate proposals');

    // Industrial Daughter Colony, Bionic Xeno-Forge & Diabolus Boss, Cosmic Dyson Collector
    const propDaughter = generateAutonomousSimProposal(state, {
      day: 16,
      era: 'industrial',
      population: 12,
      proposerId: ids32.architect,
      preferredKind: 'found_daughter_colony',
    });
    const propXeno = generateAutonomousSimProposal(state, {
      day: 28,
      era: 'bionic',
      hasAlienArtifacts: true,
      proposerId: ids32.biotech,
    });
    const propDiabolus = generateAutonomousSimProposal(state, {
      day: 30,
      era: 'bionic',
      hasMechanitor: true,
      proposerId: ids32.marshal,
      preferredKind: 'summon_diabolus_boss',
    });
    const propDyson = generateAutonomousSimProposal(state, {
      day: 52,
      era: 'cosmic',
      powerSurplusPct: -15,
      proposerId: ids32.voyager,
    });
    check(propDaughter.created && propDaughter.proposal?.kind === 'found_daughter_colony' && propDaughter.proposal.cost.silver === 420, 'Industrial era must generate Found Daughter Colony');
    check(propXeno.created && propXeno.proposal?.kind === 'commission_alien_xeno_forge' && propXeno.proposal.cost.component === 6, `Bionic era with alien artifacts must generate Commission Alien Xeno-Forge (got ${propXeno.proposal?.kind})`);
    check(propDiabolus.created && propDiabolus.proposal?.kind === 'summon_diabolus_boss' && propDiabolus.proposal.cost.steel === 110, 'Bionic era must generate Summon Diabolus Boss');
    check(propDyson.created && propDyson.proposal?.kind === 'build_dyson_collector' && propDyson.proposal.cost.silver === 640 && propDyson.proposal.cost.component === 10, `Cosmic era power strain must generate Build Dyson Collector (got ${propDyson.proposal?.kind})`);
    collectText(
      propDefRes.proposal?.motivation,
      propFestRes.proposal?.motivation,
      propSchoolRes.proposal?.motivation,
      propDaughter.proposal?.motivation,
      propXeno.proposal?.motivation,
      propDiabolus.proposal?.motivation,
      propDyson.proposal?.motivation
    );

    // ========================================================================
    // 6. Multi-Sim Council Debates: Endorse / Question / Oppose & Transcripts
    // ========================================================================
    const idPurist = makeUid32('puris', 9);
    let debateBase = assignOrEvolveColonistLifeGoal(propXeno.state, {
      id: idPurist,
      name: 'Orin Greaves',
      trait: 'Pessimist',
      skills: { growing: 10, cooking: 9 },
      ideologyMemes: ['flesh_purity'],
      relations: { [ids32.biotech]: -55 },
    }).state;
    debateBase = assignOrEvolveColonistLifeGoal(debateBase, {
      id: ids32.scholar,
      name: 'Sora Vex',
      relations: { [ids32.biotech]: 70 },
    }).state;

    const xenoPropId = propXeno.proposal!.id;
    const debXeno = deliberateProposalAmongSims(
      debateBase,
      xenoPropId,
      [
        { id: ids32.biotech }, // Proposer included intentionally -> must be excluded from self-voting!
        { id: ids32.scholar }, // Progressivist + void_worship + friend -> ENDORSE
        { id: ids32.voyager, relationshipToProposer: 35 }, // Expansionist ally -> ENDORSE
        { id: ids32.marshal, relationshipToProposer: 0 }, // Guardian neutral -> QUESTION
        { id: idPurist, survivalStress: 60 }, // Traditionalist + flesh_purity + rival + stress -> OPPOSE
      ],
      { survivalStress: 20 }
    );

    check(debXeno.debated && debXeno.proposal?.status === 'debated', 'Proposal must transition to debated after council deliberation');
    check(
      !debXeno.endorserIds.includes(ids32.biotech) && debXeno.stancesByColonistId[ids32.biotech] === undefined,
      'Proposer must be excluded from self-voting in council tallies'
    );
    check(
      debXeno.stancesByColonistId[ids32.scholar] === 'endorse' && debXeno.endorserIds.includes(ids32.scholar),
      `Progressivist friend Sora must Endorse Alien Xeno-Forge (got ${debXeno.stancesByColonistId[ids32.scholar]})`
    );
    check(
      debXeno.stancesByColonistId[ids32.marshal] === 'question' && debXeno.questionerIds.includes(ids32.marshal),
      `Neutral Guardian Ronan must Question Alien Xeno-Forge (got ${debXeno.stancesByColonistId[ids32.marshal]})`
    );
    check(
      debXeno.stancesByColonistId[idPurist] === 'oppose' && debXeno.opposerIds.includes(idPurist),
      `Flesh-Purity Traditionalist rival Orin must Oppose Alien Xeno-Forge (got ${debXeno.stancesByColonistId[idPurist]})`
    );
    check(
      debXeno.transcript.length >= 2 && debXeno.transcript.length <= 4,
      `Council dialogue transcript must contain 2..4 crisp lines (got ${debXeno.transcript.length})`
    );
    check(
      debXeno.transcript.every(
        (line) =>
          line.speakerId.length === 32 &&
          line.speakerName.length > 0 &&
          SIM_DEBATE_STANCES.includes(line.stance) &&
          line.line.length > 15
      ),
      'Every transcript line must carry full 32-char speakerId, speakerName, stance, and plain-English dialogue'
    );
    check(
      debXeno.factionSplit && debXeno.state.factionTension > debateBase.factionTension && debXeno.state.totalDebatesHeld === 1,
      'Split council debate must flag factionSplit, nudge tension, and increment totalDebatesHeld'
    );
    for (const line of debXeno.transcript) {
      collectText(line.speakerName, line.line);
    }
    collectText(debXeno.summary);

    // Ideology-specific debate checks: Dynasty Founder opposes Diabolus Boss while Raider Guardian endorses it
    const debDiabolus = deliberateProposalAmongSims(propDiabolus.state, propDiabolus.proposal!.id, [
      { id: ids32.dynasty, relationshipToProposer: -10 }, // Dynasty Founder -> OPPOSE (risks family!)
      { id: ids32.biotech, ideologyMemes: ['transhumanist'] }, // Biotech Pioneer -> ENDORSE
      { id: makeUid32('ext01', 42), name: 'External Scout', civicFaction: 'guardians', ideologyMemes: ['raider'] },
    ]);
    check(
      debDiabolus.stancesByColonistId[ids32.dynasty] === 'oppose' &&
        debDiabolus.stancesByColonistId[ids32.biotech] === 'endorse' &&
        debDiabolus.state.minds.length === propDiabolus.state.minds.length,
      'Dynasty Founder must oppose Diabolus Boss, Biotech must endorse, and external participant must not mutate roster'
    );

    // Relationship affinity flip test: same sim with +85 close friend vs -85 bitter rival
    const friendDeb = deliberateProposalAmongSims(propFestRes.state, propFestRes.proposal!.id, [
      { id: ids32.voyager, relationshipToProposer: 85 },
      { id: ids32.architect, relationshipToProposer: 0 },
    ]);
    const rivalDeb = deliberateProposalAmongSims(propFestRes.state, propFestRes.proposal!.id, [
      { id: ids32.voyager, relationshipToProposer: -85 },
      { id: ids32.architect, relationshipToProposer: 0 },
    ]);
    check(
      friendDeb.stancesByColonistId[ids32.voyager] === 'endorse' && rivalDeb.stancesByColonistId[ids32.voyager] === 'oppose',
      `Relationship affinity must swing council stance (+85=${friendDeb.stancesByColonistId[ids32.voyager]}, -85=${rivalDeb.stancesByColonistId[ids32.voyager]})`
    );

    // Survival stress test: severe stress boosts survival-essential Hydroponics while opposing luxury Lantern Festival
    const stressHydro = deliberateProposalAmongSims(
      propHydroRes.state,
      propHydroRes.proposal!.id,
      [ids32.artisan, ids32.diplomat, ids32.marshal],
      { survivalStress: 80 }
    );
    const stressFest = deliberateProposalAmongSims(
      propFestRes.state,
      propFestRes.proposal!.id,
      [ids32.architect, ids32.marshal, ids32.voyager],
      { survivalStress: 80 }
    );
    check(stressHydro.endorserIds.length >= 2, `High survival stress must rally support for Hydroponics (${stressHydro.endorserIds.length} yes)`);
    check(stressFest.opposerIds.length >= 2, `High survival stress must trigger opposition against Festival (${stressFest.opposerIds.length} no)`);

    // Single-participant transcript yields 2 lines; 7-voter council caps transcript at 4 lines; unknown proposal blocked
    const singleDeb = deliberateProposalAmongSims(propHydroRes.state, propHydroRes.proposal!.id, [ids32.marshal]);
    const crowdDeb = deliberateProposalAmongSims(propHydroRes.state, propHydroRes.proposal!.id);
    const missingDeb = deliberateProposalAmongSims(propHydroRes.state, 'prop_nonexistent');
    check(singleDeb.transcript.length === 2, `1-voter council transcript must include proposer opening for 2 lines (got ${singleDeb.transcript.length})`);
    check(crowdDeb.transcript.length === 4, `7-voter council transcript must cap cleanly at 4 lines (got ${crowdDeb.transcript.length})`);
    check(!missingDeb.debated && missingDeb.proposal === null, 'Unknown proposalId in deliberateProposalAmongSims must fail gracefully');

    // ========================================================================
    // 7. Hands-Free Autonomous Leader Resolution: Approve / Defer / Veto & Atomic Rollback
    // ========================================================================
    const richTreasury: SimColonyTreasury = {
      silver: 1200,
      wood: 300,
      steel: 500,
      component: 20,
      foodDaysRemaining: 12,
    };
    const miraBefore = debXeno.state.minds.find((m) => m.id === ids32.biotech)!.progress;
    const approveRes = resolveSimProposalAutonomously(debXeno.state, xenoPropId, richTreasury, {
      leaderName: 'chief_governor_hal', // verify snake_case sanitization on leader name!
      day: 29,
    });
    check(
      approveRes.ok && !approveRes.rolledBack && approveRes.decision === 'approved' && approveRes.proposal?.status === 'approved',
      `Healthy treasury & net endorsement must autonomously Approve Xeno-Forge (got ${approveRes.decision})`
    );
    check(
      approveRes.treasury.silver === 880 &&
        approveRes.treasury.wood === 280 &&
        approveRes.treasury.steel === 360 &&
        approveRes.treasury.component === 14 &&
        richTreasury.silver === 1200,
      'Approve must atomically deduct exact silver/wood/steel/component without mutating caller treasury'
    );
    check(
      approveRes.rationale.includes('Chief Governor Hal') && !SNAKE_CASE_REGEX.test(approveRes.rationale),
      `Leader rationale must sanitize leader name to plain English (got "${approveRes.rationale}")`
    );
    const miraAfter = approveRes.state.minds.find((m) => m.id === ids32.biotech)!;
    const soraAfter = approveRes.state.minds.find((m) => m.id === ids32.scholar)!;
    const orinAfter = approveRes.state.minds.find((m) => m.id === idPurist)!;
    check(
      approveRes.proposerProgressDelta === 12 && miraAfter.progress === miraBefore + 12 && miraAfter.proposalsApproved === 1,
      `Approve must award proposer +12 goal progress (got delta=${approveRes.proposerProgressDelta})`
    );
    check(
      miraAfter.proposalMoodDelta === 3 && soraAfter.proposalMoodDelta === 3 && approveRes.supporterMoodDelta === 3,
      `Approve must award proposer & endorsers +3 mood (got mira=${miraAfter.proposalMoodDelta}, sora=${soraAfter.proposalMoodDelta})`
    );
    check(
      orinAfter.proposalMoodDelta === -2 && approveRes.opposerMoodDelta === -2,
      `Approve must apply -2 brief dissent to opposers (got orin=${orinAfter.proposalMoodDelta})`
    );
    collectText(approveRes.rationale, approveRes.summary);

    // Approving proposal when proposer is at 92% promotes them to Fulfilled (100%)!
    const nearFulState = assignOrEvolveColonistLifeGoal(propHydroRes.state, {
      id: ids32.biotech,
      name: 'Mira Chen',
      progressDelta: 92,
    }).state;
    const fulfillViaApprove = resolveSimProposalAutonomously(nearFulState, propHydroRes.proposal!.id, richTreasury, {
      mode: 'manual',
      manualDecision: 'approve',
      day: 12,
    });
    const miraFul = fulfillViaApprove.state.minds.find((m) => m.id === ids32.biotech)!;
    check(
      miraFul.progress === 100 &&
        miraFul.stage === 'fulfilled' &&
        miraFul.fulfilledDay === 12 &&
        fulfillViaApprove.proposerProgressDelta === 8 &&
        fulfillViaApprove.state.totalAmbitionsFulfilled === 1,
      'Approving a proposal that crosses 100% progress must fulfill the proposer ambition cleanly'
    );

    // Double-resolution guard, missing proposal guard & post-resolution debate guard
    const dupResolve = resolveSimProposalAutonomously(approveRes.state, xenoPropId, approveRes.treasury);
    const missingResolve = resolveSimProposalAutonomously(approveRes.state, 'prop_missing', approveRes.treasury);
    const dupDebate = deliberateProposalAmongSims(approveRes.state, xenoPropId);
    check(
      !dupResolve.ok && dupResolve.rolledBack && dupResolve.decision === 'rejected' && dupResolve.treasury.silver === approveRes.treasury.silver && dupResolve.proposerProgressDelta === 0,
      'Double-resolving an approved proposal must roll back with zero duplicate deductions or progress'
    );
    check(!missingResolve.ok && missingResolve.rolledBack && missingResolve.proposal === null, 'Unknown proposalId must roll back cleanly');
    check(!dupDebate.debated, 'Re-debating an already resolved proposal must be blocked');

    // Autonomous DEFER when supplies are short (without famine) -> zero cost, queues cleanly
    const leanTreasury: SimColonyTreasury = {
      silver: 500,
      wood: 200,
      steel: 20, // short! Hydroponics needs 60 steel
      component: 5,
      foodDaysRemaining: 8,
    };
    const deferRes = resolveSimProposalAutonomously(stressHydro.state, propHydroRes.proposal!.id, leanTreasury, {
      leaderName: 'Governor Hal',
      day: 9,
    });
    check(
      deferRes.ok &&
        !deferRes.rolledBack &&
        deferRes.decision === 'deferred' &&
        deferRes.proposal?.status === 'deferred' &&
        deferRes.proposal.deferredCount === 1,
      `Material shortfall on supported proposal must autonomously Defer (got ${deferRes.decision})`
    );
    check(
      deferRes.costsDeducted.silver === 0 &&
        deferRes.costsDeducted.steel === 0 &&
        deferRes.treasury.silver === leanTreasury.silver &&
        deferRes.treasury.steel === leanTreasury.steel &&
        deferRes.proposerProgressDelta === 0 &&
        deferRes.proposerMoodDelta === 0,
      'Deferred proposal must spend zero resources and grant zero free progress/mood'
    );
    collectText(deferRes.rationale, deferRes.summary);

    // Re-evaluating deferred proposal once steel arrives approves cleanly!
    const restockedTreasury: SimColonyTreasury = { ...leanTreasury, steel: 150 };
    const deferredNowApproved = resolveSimProposalAutonomously(
      deferRes.state,
      propHydroRes.proposal!.id,
      restockedTreasury,
      { leaderName: 'Governor Hal', day: 11 }
    );
    check(
      deferredNowApproved.ok &&
        deferredNowApproved.decision === 'approved' &&
        deferredNowApproved.treasury.steel === 90 &&
        deferredNowApproved.treasury.silver === 380,
      'Deferred proposal must cleanly approve once supplies arrive and deduct exact costs'
    );

    // Autonomous DEFER to protect silver reserve floor on non-risky industrial Schoolhouse
    const floorSilverTreasury: SimColonyTreasury = {
      silver: 200, // Schoolhouse costs 160 -> leaves 40 < 100 floor!
      wood: 200,
      steel: 200,
      component: 5,
      foodDaysRemaining: 10,
    };
    const deferReserveRes = resolveSimProposalAutonomously(
      propSchoolRes.state,
      propSchoolRes.proposal!.id,
      floorSilverTreasury,
      { leaderName: 'Governor Hal', day: 14 }
    );
    check(
      deferReserveRes.ok && deferReserveRes.decision === 'deferred' && deferReserveRes.treasury.silver === 200,
      `Non-risky proposal breaching silver reserve floor must autonomously Defer (got ${deferReserveRes.decision})`
    );

    // Autonomous VETO protecting critical food reserves (proposer -4 frustration, tension +5)
    const famineTreasury: SimColonyTreasury = {
      silver: 900,
      wood: 300,
      steel: 300,
      component: 10,
      foodDaysRemaining: 1.5, // below default floor 3!
    };
    const tensionBeforeVeto = propFestRes.state.factionTension;
    const vetoFoodRes = resolveSimProposalAutonomously(propFestRes.state, propFestRes.proposal!.id, famineTreasury, {
      leaderName: 'Governor Hal',
      day: 11,
    });
    const diplomatAfterVeto = vetoFoodRes.state.minds.find((m) => m.id === ids32.diplomat)!;
    check(
      vetoFoodRes.ok &&
        !vetoFoodRes.rolledBack &&
        vetoFoodRes.decision === 'vetoed' &&
        vetoFoodRes.proposal?.status === 'vetoed' &&
        vetoFoodRes.costsDeducted.silver === 0 &&
        vetoFoodRes.treasury.silver === famineTreasury.silver,
      `Critical food shortage must autonomously Veto luxury proposal with zero treasury deduction (got ${vetoFoodRes.decision})`
    );
    check(
      vetoFoodRes.rationale.toLowerCase().includes('food') &&
        vetoFoodRes.proposerMoodDelta === -4 &&
        vetoFoodRes.opposerMoodDelta === 0 &&
        diplomatAfterVeto.proposalMoodDelta === -4 &&
        diplomatAfterVeto.proposalsVetoed === 1 &&
        vetoFoodRes.factionTensionDelta === 5 &&
        vetoFoodRes.state.factionTension === tensionBeforeVeto + 5,
      `Veto must cite food protection, apply -4 proposer frustration & +5 faction tension (got mood=${diplomatAfterVeto.proposalMoodDelta}, tensionDelta=${vetoFoodRes.factionTensionDelta})`
    );
    collectText(vetoFoodRes.rationale, vetoFoodRes.summary);

    // Even during famine, Leader APPROVES survival-essential Expand Hydroponics Wing when affordable!
    const famineHydroApprove = resolveSimProposalAutonomously(
      propHydroRes.state,
      propHydroRes.proposal!.id,
      famineTreasury,
      { leaderName: 'Governor Hal', day: 11 }
    );
    check(
      famineHydroApprove.ok && famineHydroApprove.decision === 'approved' && famineHydroApprove.treasury.silver === 780,
      `Under famine, Leader must still approve survival-essential Hydroponics Wing when affordable (got ${famineHydroApprove.decision})`
    );

    // Autonomous VETO protecting critical silver reserves & honoring strong council opposition
    const tightSilverTreasury: SimColonyTreasury = {
      silver: 340, // Xeno-Forge costs 320 -> leaves 20 < 100 silver floor!
      wood: 200,
      steel: 300,
      component: 10,
      foodDaysRemaining: 9,
    };
    const vetoSilverRes = resolveSimProposalAutonomously(debXeno.state, xenoPropId, tightSilverTreasury, {
      leaderName: 'Governor Hal',
      day: 29,
    });
    check(
      vetoSilverRes.ok && vetoSilverRes.decision === 'vetoed' && vetoSilverRes.treasury.silver === tightSilverTreasury.silver && vetoSilverRes.rationale.toLowerCase().includes('silver'),
      `Risky spending breaching critical silver floor must autonomously Veto (got ${vetoSilverRes.decision})`
    );

    const vetoOppositionRes = resolveSimProposalAutonomously(stressFest.state, propFestRes.proposal!.id, richTreasury, {
      leaderName: 'Governor Hal',
      day: 11,
    });
    check(
      vetoOppositionRes.ok && vetoOppositionRes.decision === 'vetoed' && vetoOppositionRes.rationale.toLowerCase().includes('opposition'),
      `Strong council opposition on luxury proposal must autonomously Veto even with rich treasury (got ${vetoOppositionRes.decision})`
    );

    // Manual defer & manual veto explicit modes
    const manualDefer = resolveSimProposalAutonomously(debXeno.state, xenoPropId, richTreasury, {
      mode: 'manual',
      manualDecision: 'defer',
      leaderName: 'Player Commander',
    });
    const manualVeto = resolveSimProposalAutonomously(debXeno.state, xenoPropId, richTreasury, {
      mode: 'manual',
      manualDecision: 'veto',
      leaderName: 'Player Commander',
    });
    check(manualDefer.ok && manualDefer.decision === 'deferred' && manualDefer.treasury.silver === 1200, 'Manual defer must queue without cost');
    check(manualVeto.ok && manualVeto.decision === 'vetoed' && manualVeto.proposerMoodDelta === -4, 'Manual veto must apply -4 proposer frustration');

    // Strict ATOMIC ROLLBACK on manual Approve shortfall (1 single Component short!)
    const almostEnoughTreasury: SimColonyTreasury = {
      silver: 5000,
      wood: 5000,
      steel: 5000,
      component: 5, // Xeno-Forge requires 6 components!
      foodDaysRemaining: 20,
    };
    const rollbackRes = resolveSimProposalAutonomously(debXeno.state, xenoPropId, almostEnoughTreasury, {
      mode: 'manual',
      manualDecision: 'approve',
      leaderName: 'Player Commander',
    });
    check(
      !rollbackRes.ok &&
        rollbackRes.rolledBack &&
        rollbackRes.decision === 'rejected' &&
        rollbackRes.shortfalls.some((s) => s.includes('Component')),
      'Manual Approve with 1-Component shortfall must reject and report Component shortfall'
    );
    check(
      rollbackRes.treasury.silver === 5000 &&
        rollbackRes.treasury.wood === 5000 &&
        rollbackRes.treasury.steel === 5000 &&
        rollbackRes.treasury.component === 5 &&
        rollbackRes.proposal?.status === 'debated' &&
        rollbackRes.proposerProgressDelta === 0,
      'Atomic rollback must leave ALL 4 treasury resources and proposal/mind state 100% unchanged'
    );
    collectText(rollbackRes.rationale, rollbackRes.summary);

    // Zero-freebie tamper guard (zero-cost & negative-cost proposals rejected atomically!)
    const tamperedZeroState: FreeThinkingSimMindsState = {
      ...debXeno.state,
      proposals: debXeno.state.proposals.map((p) =>
        p.id === xenoPropId ? { ...p, cost: { silver: 0, wood: 0, steel: 0, component: 0 } } : p
      ),
    };
    const tamperedNegState: FreeThinkingSimMindsState = {
      ...debXeno.state,
      proposals: debXeno.state.proposals.map((p) =>
        p.id === xenoPropId ? { ...p, cost: { silver: -200, wood: 0, steel: 0, component: 0 } } : p
      ),
    };
    const zeroGuard = resolveSimProposalAutonomously(tamperedZeroState, xenoPropId, richTreasury, {
      mode: 'manual',
      manualDecision: 'approve',
    });
    const negGuard = resolveSimProposalAutonomously(tamperedNegState, xenoPropId, richTreasury, {
      mode: 'manual',
      manualDecision: 'approve',
    });
    check(!zeroGuard.ok && zeroGuard.rolledBack && zeroGuard.treasury.silver === 1200, 'Zero-cost tampered proposal must be rejected atomically');
    check(!negGuard.ok && negGuard.rolledBack && negGuard.treasury.silver === 1200, 'Negative-cost tampered proposal must be rejected atomically (zero arbitrage)');

    // Lantern Festival approval relieves faction tension by -5
    const festApproved = resolveSimProposalAutonomously(propFestRes.state, propFestRes.proposal!.id, richTreasury, {
      mode: 'manual',
      manualDecision: 'approve',
      leaderName: 'Governor Hal',
    });
    check(
      festApproved.ok && festApproved.factionTensionDelta === -5 && festApproved.state.factionTension === propFestRes.state.factionTension - 5,
      `Approving Lantern Festival must relieve faction tension by -5 (got ${festApproved.factionTensionDelta})`
    );

    // Hands-free daily autopilot loop: propose -> debate -> resolve + auto-resume deferred proposal!
    const autoStep1 = stepFreeThinkingSimMindsDaily(state, {
      days: 3,
      era: 'frontier',
      season: 'autumn',
      foodDaysRemaining: 5,
      autoProposeAndResolve: true,
      treasury: { silver: 800, wood: 300, steel: 300, component: 10, foodDaysRemaining: 5 },
      leaderName: 'Autonomous Steward',
    });
    check(
      autoStep1.report.generatedProposalId !== null &&
        autoStep1.report.resolvedProposalId === autoStep1.report.generatedProposalId &&
        autoStep1.report.leaderDecision === 'approved' &&
        autoStep1.treasury !== null &&
        autoStep1.treasury.silver < 800,
      `Hands-free daily autopilot must propose, debate, and resolve autonomously with real cost deduction (decision=${autoStep1.report.leaderDecision})`
    );

    const autoResumeDeferred = stepFreeThinkingSimMindsDaily(deferRes.state, {
      days: 1,
      autoProposeAndResolve: true,
      treasury: restockedTreasury,
      leaderName: 'Autonomous Steward',
    });
    check(
      autoResumeDeferred.report.resolvedProposalId === propHydroRes.proposal!.id &&
        autoResumeDeferred.report.leaderDecision === 'approved' &&
        autoResumeDeferred.treasury!.steel === 90,
      'Hands-free daily autopilot must automatically revisit and approve deferred proposals once supplies arrive'
    );

    // Temporary proposal mood expires cleanly after 3 days & faction tension decays gently
    const afterMoodDecay = stepFreeThinkingSimMindsDaily(approveRes.state, { days: 4 }).state;
    const soraDecayed = afterMoodDecay.minds.find((m) => m.id === ids32.scholar)!;
    const orinDecayed = afterMoodDecay.minds.find((m) => m.id === idPurist)!;
    check(
      soraDecayed.proposalMoodDelta === 0 && soraDecayed.proposalMoodRemainingDays === 0 && orinDecayed.proposalMoodDelta === 0,
      'Temporary proposal mood bonuses and dissent must expire cleanly after duration'
    );
    check(
      afterMoodDecay.factionTension < approveRes.state.factionTension,
      'Faction tension must decay gently over peaceful days'
    );

    // ========================================================================
    // 8. Dual-Mode Lossless Save Round-Trip (Rich <= 2,500 B & Compact <= 850 B)
    // ========================================================================
    let saveTestState = state;
    saveTestState = assignOrEvolveColonistLifeGoal(saveTestState, {
      id: ids32.biotech,
      name: 'Mira Chen',
      progressDelta: 72,
    }).state;
    saveTestState = assignOrEvolveColonistLifeGoal(saveTestState, {
      id: ids32.architect,
      name: 'Bram Stone',
      idleDaysDelta: 7,
    }).state;
    const sp1 = generateAutonomousSimProposal(saveTestState, {
      day: 12,
      era: 'frontier',
      season: 'winter',
      foodDaysRemaining: 4,
      proposerId: ids32.biotech,
    });
    const sd1 = deliberateProposalAmongSims(sp1.state, sp1.proposal!.id, [
      ids32.architect,
      ids32.marshal,
      ids32.dynasty,
    ]);
    const sr1 = resolveSimProposalAutonomously(sd1.state, sp1.proposal!.id, richTreasury, {
      leaderName: 'Governor Hal',
      day: 12,
    });
    const sp2 = generateAutonomousSimProposal(sr1.state, {
      day: 14,
      era: 'industrial',
      childrenCount: 2,
      proposerId: ids32.dynasty,
      preferredKind: 'fund_schoolhouse_expansion',
    });
    const sd2 = deliberateProposalAmongSims(sp2.state, sp2.proposal!.id, [
      ids32.diplomat,
      ids32.artisan,
      ids32.scholar,
    ]);
    const sr2 = resolveSimProposalAutonomously(
      sd2.state,
      sp2.proposal!.id,
      { silver: 50, wood: 10, steel: 10, component: 0, foodDaysRemaining: 9 },
      { day: 14 }
    );
    const sp3 = generateAutonomousSimProposal(sr2.state, {
      day: 16,
      era: 'bionic',
      hasAlienArtifacts: true,
      proposerId: ids32.scholar,
      preferredKind: 'commission_alien_xeno_forge',
    });
    const sd3 = deliberateProposalAmongSims(sp3.state, sp3.proposal!.id, [
      ids32.biotech,
      ids32.voyager,
      ids32.marshal,
    ]);
    saveTestState = sd3.state;

    // 8a. Rich Save (<= 2,500 B) lossless round-trip
    const richJson = serializeFreeThinkingSimMindsForSave(saveTestState);
    const richModeJson = serializeFreeThinkingSimMindsForSave(saveTestState, { mode: 'rich' });
    richBytes8 = getFreeThinkingSimMindsSaveBytes(saveTestState);
    check(richJson === richModeJson, 'Default serialization must match explicit { mode: "rich" }');
    check(
      richBytes8 > 0 && richBytes8 <= FREE_SIM_MINDS_RICH_MAX_BYTES,
      `8-colonist rich save with 32-char IDs & 3 debated proposals must be <= 2500 B (got ${richBytes8} B)`
    );
    const restoredRich = deserializeFreeThinkingSimMindsFromSave(richJson);
    check(
      restoredRich.seed === saveTestState.seed &&
        restoredRich.day === saveTestState.day &&
        restoredRich.factionTension === saveTestState.factionTension &&
        restoredRich.totalProposalsApproved === saveTestState.totalProposalsApproved &&
        restoredRich.totalProposalsDeferred === saveTestState.totalProposalsDeferred &&
        restoredRich.totalDebatesHeld === saveTestState.totalDebatesHeld,
      'Rich save round-trip must losslessly restore seed, day, tension & council counters'
    );
    check(
      restoredRich.minds.length === 8 && restoredRich.proposals.length === 3,
      'Rich save round-trip must restore all 8 colonist minds and all 3 proposals'
    );
    check(
      saveTestState.minds.every((orig, idx) => {
        const dec = restoredRich.minds[idx];
        return (
          dec &&
          dec.id === orig.id &&
          dec.id.length === 32 &&
          dec.lifeGoalId === orig.lifeGoalId &&
          dec.civicFaction === orig.civicFaction &&
          dec.progress === orig.progress &&
          dec.stage === orig.stage &&
          dec.unmetDays === orig.unmetDays &&
          dec.ambitionMoodModifier === orig.ambitionMoodModifier &&
          dec.ambitionWorkModifier === orig.ambitionWorkModifier &&
          dec.proposalMoodDelta === orig.proposalMoodDelta &&
          dec.nobleTitle === orig.nobleTitle &&
          dec.combatRole === orig.combatRole &&
          dec.isMechanitor === orig.isMechanitor &&
          dec.ideologyMemes.join(',') === orig.ideologyMemes.join(',')
        );
      }),
      'Rich save round-trip must preserve every 32-char ID, life goal, faction, progress, stage, modifiers, memes & role flags'
    );
    check(
      saveTestState.proposals.every((orig, idx) => {
        const dec = restoredRich.proposals[idx];
        return (
          dec &&
          dec.id === orig.id &&
          dec.kind === orig.kind &&
          dec.status === orig.status &&
          dec.proposerId === orig.proposerId &&
          dec.proposerId.length === 32 &&
          dec.cost.silver === orig.cost.silver &&
          dec.cost.steel === orig.cost.steel &&
          dec.endorserIds.join(',') === orig.endorserIds.join(',') &&
          dec.opposerIds.join(',') === orig.opposerIds.join(',') &&
          dec.leaderDecision === orig.leaderDecision &&
          dec.transcript.length === orig.transcript.length
        );
      }),
      'Rich save round-trip must preserve all 3 proposals, exact costs, 32-char proposer/voter IDs, decisions & transcripts'
    );

    // 8b. Compact Wire Save (<= 850 B) lossless round-trip!
    const compactJson = serializeFreeThinkingSimMindsForSave(saveTestState, { compact: true });
    const compactModeJson = serializeFreeThinkingSimMindsForSave(saveTestState, { mode: 'compact' });
    compactBytes8 = getFreeThinkingSimMindsSaveBytes(saveTestState, { compact: true });
    check(compactJson === compactModeJson, '{ compact: true } and { mode: "compact" } must produce identical wire payloads');
    check(
      compactBytes8 > 0 && compactBytes8 <= FREE_SIM_MINDS_COMPACT_MAX_BYTES,
      `8-colonist compact wire save with full 32-char IDs & 3 proposals must be <= 850 B (got ${compactBytes8} B)`
    );
    const restoredCompact = deserializeFreeThinkingSimMindsFromSave(compactJson);
    check(
      restoredCompact.seed === saveTestState.seed &&
        restoredCompact.day === saveTestState.day &&
        restoredCompact.factionTension === saveTestState.factionTension &&
        restoredCompact.minds.length === 8 &&
        restoredCompact.proposals.length === 3,
      'Compact wire save (<= 850 B) must losslessly restore seed, day, tension, all 8 minds & all 3 proposals'
    );
    check(
      restoredCompact.minds.every(
        (m, idx) =>
          m.id === saveTestState.minds[idx].id &&
          m.id.length === 32 &&
          m.lifeGoalId === saveTestState.minds[idx].lifeGoalId &&
          m.civicFaction === saveTestState.minds[idx].civicFaction &&
          m.progress === saveTestState.minds[idx].progress &&
          m.stage === saveTestState.minds[idx].stage &&
          m.unmetDays === saveTestState.minds[idx].unmetDays &&
          m.ambitionMoodModifier === saveTestState.minds[idx].ambitionMoodModifier
      ),
      'Compact wire save must preserve all 8 full 32-char IDs, life goals, factions, progress, stages, unmetDays & mood modifiers'
    );
    check(
      restoredCompact.proposals.every(
        (p, idx) =>
          p.id === saveTestState.proposals[idx].id &&
          p.proposerId === saveTestState.proposals[idx].proposerId &&
          p.status === saveTestState.proposals[idx].status &&
          p.cost.silver === saveTestState.proposals[idx].cost.silver &&
          p.motivation.length > 15 &&
          p.transcript.length >= 2 &&
          !SNAKE_CASE_REGEX.test(p.motivation)
      ),
      'Compact wire decode must reconstruct exact proposal costs and crisp plain-English motivations/transcripts'
    );

    // Tight custom maxBytes budget guard
    const tightCompactBytes = getFreeThinkingSimMindsSaveBytes(saveTestState, {
      compact: true,
      maxBytes: 680,
      protectedColonistIds: [ids32.biotech],
    });
    check(tightCompactBytes <= 680, `Custom compact maxBytes (680 B) must be enforced strictly (got ${tightCompactBytes} B)`);

    // Pre-parsed object decode & malformed payload graceful fallback
    const parsedObj = JSON.parse(compactJson);
    const fromObj = deserializeFreeThinkingSimMindsFromSave(parsedObj);
    const fromCorrupt = deserializeFreeThinkingSimMindsFromSave('{not-valid-json');
    const fromNull = deserializeFreeThinkingSimMindsFromSave(null);
    check(fromObj.minds.length === 8, 'Deserializer must accept pre-parsed compact wire objects');
    check(fromCorrupt.minds.length === 0 && fromNull.seed === DEFAULT_FREE_SIM_MINDS_SEED, 'Deserializer must fall back cleanly on malformed inputs');

    // MAX-CAPACITY Stress Test: 16 colonists ALL with 32-char uid('col') IDs!
    let stressState = saveTestState;
    for (let i = 9; i <= MAX_TRACKED_SIM_MINDS; i += 1) {
      stressState = assignOrEvolveColonistLifeGoal(stressState, {
        id: makeUid32(`str${i}`, i),
        name: `Settler Stress ${i}`,
        trait: i % 2 === 0 ? 'Industrious' : 'Brave',
        skills: { construction: i % 15, shooting: (i * 3) % 15, intellectual: (i * 5) % 15 },
        progressDelta: (i * 7) % 95,
      }).state;
    }
    const cap17 = assignOrEvolveColonistLifeGoal(stressState, {
      id: makeUid32('over1', 17),
      name: 'Overflow Settler',
    });
    check(stressState.minds.length === MAX_TRACKED_SIM_MINDS && !cap17.created && cap17.mind === null, `Roster must cap cleanly at ${MAX_TRACKED_SIM_MINDS} tracked colonists`);

    const stressRichJson = serializeFreeThinkingSimMindsForSave(stressState);
    richBytesMaxCap = getFreeThinkingSimMindsSaveBytes(stressState);
    const stressRichDecoded = deserializeFreeThinkingSimMindsFromSave(stressRichJson);
    check(richBytesMaxCap <= FREE_SIM_MINDS_RICH_MAX_BYTES, `16-colonist MAX-CAPACITY rich save must stay <= 2500 B (got ${richBytesMaxCap} B)`);
    check(
      stressRichDecoded.minds.length === 16 && stressRichDecoded.minds.every((m) => m.id.length === 32),
      '16-colonist MAX-CAPACITY rich save must preserve ALL 16 full 32-char IDs without truncation'
    );

    const protectedHeroId = ids32.biotech;
    const stressCompactJson = serializeFreeThinkingSimMindsForSave(stressState, {
      compact: true,
      protectedColonistIds: [protectedHeroId],
    });
    compactBytesMaxCap = getFreeThinkingSimMindsSaveBytes(stressState, {
      compact: true,
      protectedColonistIds: [protectedHeroId],
    });
    const stressCompactDecoded = deserializeFreeThinkingSimMindsFromSave(stressCompactJson);
    check(compactBytesMaxCap <= FREE_SIM_MINDS_COMPACT_MAX_BYTES, `16-colonist MAX-CAPACITY compact wire save must stay <= 850 B (got ${compactBytesMaxCap} B)`);
    check(
      stressCompactDecoded.minds.some((m) => m.id === protectedHeroId) &&
        stressCompactDecoded.minds.every((m) => m.id.length === 32),
      'MAX-CAPACITY compact wire save must keep protected 32-char hero ID intact and never truncate any retained ID'
    );

    // ========================================================================
    // 9. Deterministic Repeatability & Hash Audit
    // ========================================================================
    const f1 = deterministicUnitFloat(6703, 5, ids32.biotech, 'salt_a');
    const f2 = deterministicUnitFloat(6703, 5, ids32.biotech, 'salt_a');
    const f3 = deterministicUnitFloat(6704, 5, ids32.biotech, 'salt_a');
    check(f1 >= 0 && f1 < 1 && f1 === f2 && f1 !== f3, 'deterministicUnitFloat must lie in [0, 1), repeat identically, and vary by seed');

    const runDeterministicScenario = (seed: number) => {
      let s = createFreeThinkingSimMindsState({
        seed,
        day: 1,
        colonists: [
          { id: ids32.architect, name: 'Bram Stone', skills: { construction: 11, mining: 8 }, trait: 'Industrious' },
          { id: ids32.biotech, name: 'Mira Chen', skills: { medical: 12, intellectual: 10 }, isMechanitor: true, ideologyMemes: ['transhumanist'] },
          { id: ids32.marshal, name: 'Ronan Hale', skills: { shooting: 12, melee: 10 }, combatRole: 'vanguard' },
          { id: ids32.dynasty, name: 'Nora Lin', skills: { growing: 11, cooking: 9 }, married: true, childrenCount: 1 },
        ],
      });
      const step = stepFreeThinkingSimMindsDaily(s, {
        days: 3,
        era: 'frontier',
        season: 'winter',
        foodDaysRemaining: 4,
        autoProposeAndResolve: true,
        treasury: { silver: 900, wood: 200, steel: 200, component: 8, foodDaysRemaining: 4 },
      });
      s = step.state;
      return {
        rich: serializeFreeThinkingSimMindsForSave(s),
        compact: serializeFreeThinkingSimMindsForSave(s, { compact: true }),
        digest: getFreeThinkingSimMindsDigest(s),
      };
    };

    const runA = runDeterministicScenario(7711);
    const runB = runDeterministicScenario(7711);
    check(runA.rich === runB.rich, 'Identical inputs & seed must produce byte-for-byte identical Rich save');
    check(runA.compact === runB.compact, 'Identical inputs & seed must produce byte-for-byte identical Compact wire save');
    check(JSON.stringify(runA.digest) === JSON.stringify(runB.digest), 'Identical inputs & seed must produce identical telemetry digest');

    // ========================================================================
    // 10. Plain-English Telemetry Digest & Zero Raw snake_case Audit
    // ========================================================================
    const digest = getFreeThinkingSimMindsDigest(saveTestState);
    check(digest.trackedColonists === 8 && digest.colonistLines.length === 8, 'Digest must summarize all 8 colonists');
    check(digest.factionLines.length === 4 && digest.proposalLines.length === 3, 'Digest must include 4 faction lines and 3 proposal lines');
    check(digest.latestTranscriptLines.length >= 2, 'Digest must surface latest Inter-Sim Council Dialogue lines');
    check(digest.alerts.some((a) => a.includes('restless')), 'Digest alerts must flag restless colonists');
    check(digest.alerts.some((a) => a.includes('deferred')), 'Digest alerts must flag deferred proposals awaiting supplies');

    const allUserFacing: string[] = [
      ...collectedUserFacingStrings,
      digest.headline,
      digest.ambitionSummary,
      digest.factionSummary,
      digest.councilSummary,
      ...digest.colonistLines,
      ...digest.factionLines,
      ...digest.proposalLines,
      ...digest.latestTranscriptLines,
      ...digest.alerts,
      ...digest.recentChronicle,
      ...SIM_LIFE_GOAL_IDS.flatMap((id) => [
        SIM_LIFE_GOAL_CATALOG[id].label,
        SIM_LIFE_GOAL_CATALOG[id].title,
        SIM_LIFE_GOAL_CATALOG[id].description,
        ...Object.values(SIM_LIFE_GOAL_CATALOG[id].stageTitles),
      ]),
      ...SIM_CIVIC_FACTION_IDS.flatMap((id) => [
        SIM_CIVIC_FACTION_CATALOG[id].label,
        SIM_CIVIC_FACTION_CATALOG[id].motto,
        SIM_CIVIC_FACTION_CATALOG[id].description,
      ]),
      ...SIM_PROPOSAL_KINDS.flatMap((kind) => [
        SIM_PROPOSAL_CATALOG[kind].label,
        SIM_PROPOSAL_CATALOG[kind].shortTitle,
        SIM_PROPOSAL_CATALOG[kind].benefitSummary,
      ]),
      ...SIM_CAREER_STAGES.map((st) => SIM_CAREER_STAGE_LABELS[st]),
      ...SIM_COLONY_ERAS.map((e) => SIM_COLONY_ERA_LABELS[e]),
      ...SIM_DEBATE_STANCES.map((s) => SIM_DEBATE_STANCE_LABELS[s]),
      ...SIM_PROPOSAL_STATUSES.map((s) => SIM_PROPOSAL_STATUS_LABELS[s]),
      ...restoredCompact.proposals.flatMap((p) => [
        p.title,
        p.motivation,
        p.leaderRationale,
        ...p.transcript.map((l) => l.line),
      ]),
    ];

    const snakeLeaks = allUserFacing.filter((txt) => SNAKE_CASE_REGEX.test(txt));
    check(
      snakeLeaks.length === 0,
      `0 raw snake_case allowed in user-facing labels, dialogue, digest & chronicle (leaked: ${snakeLeaks.slice(0, 4).join(' | ')})`
    );

    const sanitizedText = sanitizePlainEnglishLabel('biotech_pioneer_xeno_forge', 'Fallback');
    const sanitized32 = sanitizeId('col_1767054829_valid_32_char_id!', 'fallback', 32);
    check(
      sanitizedText === 'Biotech Pioneer Xeno Forge' && !SNAKE_CASE_REGEX.test(sanitizedText),
      `sanitizePlainEnglishLabel must cleanly convert snake_case to plain English (got "${sanitizedText}")`
    );
    check(
      sanitized32 === 'col_1767054829_valid_32_char_id',
      `sanitizeId must strip invalid characters while preserving up to 32 chars (got "${sanitized32}")`
    );

    // ========================================================================
    // 11. Static Determinism & Purity Audit (0 Math.random(), 0 UI/Bridge Imports)
    // ========================================================================
    const srcPath = path.resolve(process.cwd(), 'src/game/systems/freeThinkingSimMinds.ts');
    const srcText = fs.readFileSync(srcPath, 'utf8');
    const forbiddenRng = ['Math', 'random'].join('.');
    const forbiddenBridge = ['liveRuntime', 'Bridge'].join('');
    check(!srcText.includes(forbiddenRng), 'Static audit: 0 Math.random() allowed in freeThinkingSimMinds.ts');
    check(!srcText.includes(forbiddenBridge), 'Static audit: 0 runtime-bridge imports in standalone core');
    check(!srcText.includes("from 'react'") && !srcText.includes('from "react"'), 'Static audit: 0 React/UI imports in standalone core');
    check(
      DEFAULT_LEADER_RESERVE_FLOORS.silver === 100 && DEFAULT_LEADER_RESERVE_FLOORS.foodDaysRemaining === 3,
      'Default leader reserve floors must protect critical silver (100) and food (3 days)'
    );
  } finally {
    Math.random = originalRandom;
  }

  const passed = failures.length === 0;
  const summary = passed
    ? `${assertions} assertions passed (8 life ambitions & 4 career stages, +2..+8 fulfillment joy vs -2..-6 restless drift at 6+ unmet days, 4 organic civic factions with dynamic ideology/role shifts, 8 cost-honest proposals across all 4 eras, multi-sim endorse/question/oppose 2..4 line council transcripts, hands-free autonomous Leader Approve/Defer/Veto with strict atomic cost rollback & zero freebies, full 32-char uid('col') IDs, lossless rich ${richBytes8}B / max-cap ${richBytesMaxCap}B <= 2500B & compact ${compactBytes8}B / max-cap ${compactBytesMaxCap}B <= 850B saves, deterministic repeatability, 0 Math.random, 0 raw snake_case)`
    : `${failures.length}/${assertions} assertions failed: ${failures.slice(0, 6).join(' | ')}`;

  return { passed, assertions, summary };
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1] && process.argv[1].includes('wave67FreeThinkingSimMindsCore'));

if (isDirectRun) {
  const res = runWave67FreeThinkingSimMindsCoreTests();
  console.log(`${res.passed ? 'PASS' : 'FAIL'} [wave67FreeThinkingSimMindsCore]: ${res.summary}`);
  if (!res.passed) {
    process.exit(1);
  }
}
