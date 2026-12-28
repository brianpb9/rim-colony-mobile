import { isAtCamp } from '../character/journey';
import { getColonyIndex } from '../colonyIndex';
import { SECONDS_PER_DAY } from '../constants';
import { emitLiving } from '../ai/living';
import { announce } from '../world/campNews';
import { evaluateBondArchetype, getPersonalityVectors, type BondArchetype } from './bonds';
import {
  addPawnMemory,
  adjustRelation,
  getRelation,
  registerLivingStoriesBridge,
  setSpeechBubble,
} from './social';
import type { GameState, Pawn, ResourceType, SkillKey } from '../types';

export type AmbitionKind =
  | 'master_craft'
  | 'hearth_steward'
  | 'clinic_lead'
  | 'frontier_pathfinder'
  | 'civic_leadership'
  | 'mentor_legacy';

export interface AmbitionPlan {
  id: string;
  pawnId: string;
  kind: AmbitionKind;
  title: string;
  targetSkill: SkillKey;
  targetCount: number;
  currentCount: number;
  frictionLevel: number; // 0..100, rises when blocked or overridden
  status: 'active' | 'strained' | 'completed';
  startedDay: number;
  completedDay?: number;
  lastBlocker?: string;
}

export type FavorRequestKind =
  | 'cover_watch_for_kin_signal'
  | 'yield_last_bed'
  | 'share_scarce_medicine'
  | 'swap_workshop_shift'
  | 'escort_wounded_comrade';

export type SpendableResource = Extract<ResourceType, 'wood' | 'steel' | 'meal' | 'medicine' | 'silver'>;

export interface FavorRequest {
  id: string;
  kind: FavorRequestKind;
  requesterId: string;
  targetId: string;
  createdAt: number;
  createdDay: number;
  urgency: 'low' | 'medium' | 'high';
  contextReason: string;
  restCost: number;
  timeCostSec: number;
  resourceCost?: Partial<Record<SpendableResource, number>>;
  allowBackupHandoff?: boolean;
  resumeDelaySec?: number;
  expiryWindowSec?: number;
}

export type DecisionOutcomeKind =
  | 'accepted_direct'
  | 'delegated_to_backup'
  | 'refused_busy_critical'
  | 'refused_exhausted_or_unfit'
  | 'refused_rival_or_cost'
  | 'refused_insufficient_stock';

export interface MeasuredDecisionCost {
  restDeltaExecutor: number;
  restDeltaRequester: number;
  opinionDeltaTarget: number;
  opinionDeltaBackup: number;
  timeSec: number;
  resourcesSpent: Partial<Record<SpendableResource, number>>;
}

export interface DeferredIntent {
  id: string;
  requestId: string;
  kind: FavorRequestKind;
  ownerId: string;
  originalTargetId: string;
  backupAttemptedId?: string;
  reasonDeferred: string;
  createdAt: number;
  resumeAfterSec: number;
  expiresAtSec: number;
  restCost: number;
  timeCostSec: number;
  status: 'waiting' | 'resumed_by_original' | 'resumed_by_backup' | 'self_resolved' | 'expired';
  resolvedAt?: number;
  resolvedById?: string;
  resolutionNote?: string;
}

export interface RequestEvaluation {
  requestId: string;
  outcome: DecisionOutcomeKind;
  deciderId: string;
  executorId?: string;
  backupId?: string;
  blockerReason?: string;
  why: string;
  alternative: string;
  measuredCost: MeasuredDecisionCost;
  createsDeferredIntent: boolean;
  deferredIntent?: DeferredIntent;
}

export interface SuccessionCandidateScore {
  pawnId: string;
  pawnName: string;
  competenceScore: number;
  trustScore: number;
  legacyScore: number;
  penaltyScore: number;
  totalScore: number;
  votes: number;
  pitch: string;
}

export interface SuccessionBallot {
  voterId: string;
  voterName: string;
  candidateId: string;
  reason: string;
}

export interface SuccessionDebate {
  id: string;
  day: number;
  trigger: 'leader_died' | 'leader_retired' | 'leader_away' | 'vacancy';
  formerLeaderId?: string;
  formerLeaderName?: string;
  candidates: SuccessionCandidateScore[];
  ballots: SuccessionBallot[];
  winnerId?: string;
  runnerUpId?: string;
  contested: boolean;
  margin: number;
  debateLines: string[];
  resolvedMode?: 'election' | 'steward_interim' | 'council_compromise';
  resolutionSummary?: string;
}

export type StoryletTemplateId =
  | 'quiet_hearth_vow'
  | 'rival_forge_wager'
  | 'mentor_midnight_lesson'
  | 'shieldmate_oath'
  | 'burden_shared'
  | 'whispered_leverage'
  | 'hearth_camaraderie';

export interface StoryletRecord {
  id: string;
  templateId: StoryletTemplateId;
  seasonKey: string;
  day: number;
  title: string;
  vignette: string;
  actorIds: string[];
  bondArchetype?: BondArchetype;
  score: number;
  effectSummary: string;
}

export interface StoryletDirectorResult {
  fired: boolean;
  reason: string;
  seasonKey: string;
  seasonCount: number;
  maxPerSeason: number;
  storylet?: StoryletRecord;
}

export interface LivingStoriesState {
  version: 1;
  serial: number;
  ambitions: Record<string, AmbitionPlan>;
  committedRequestIds: string[];
  deferredIntents: DeferredIntent[];
  resolutions: RequestEvaluation[];
  successionDebates: SuccessionDebate[];
  firedStorylets?: StoryletRecord[];
  storyletCountBySeason?: Record<string, number>;
}

export interface PairedCausalityComparison<T> {
  changedVariable: string;
  baseline: T;
  variant: T;
  decisionChanged: boolean;
  summary: string;
}

const CRITICAL_JOBS = new Set(['tend', 'rescue', 'firefight', 'attack']);
const SKILL_KEYS: readonly SkillKey[] = [
  'shooting',
  'melee',
  'construction',
  'mining',
  'growing',
  'cooking',
  'medical',
  'intellectual',
];

function emptyStoriesState(): LivingStoriesState {
  return {
    version: 1,
    serial: 0,
    ambitions: {},
    committedRequestIds: [],
    deferredIntents: [],
    resolutions: [],
    successionDebates: [],
  };
}

function validStoriesState(candidate: unknown): candidate is LivingStoriesState {
  if (!candidate || typeof candidate !== 'object') return false;
  const c = candidate as Partial<LivingStoriesState>;
  return (
    c.version === 1 &&
    Number.isSafeInteger(c.serial) &&
    (c.serial ?? -1) >= 0 &&
    !!c.ambitions &&
    typeof c.ambitions === 'object' &&
    !Array.isArray(c.ambitions) &&
    Array.isArray(c.committedRequestIds) &&
    Array.isArray(c.deferredIntents) &&
    Array.isArray(c.resolutions) &&
    Array.isArray(c.successionDebates)
  );
}

/**
 * Returns the persistent LivingStoriesState mirrored inside `state.campLife`
 * so save/load/export/import preserves ambitions, refusals, deferred intents,
 * and succession debates cleanly without modifying `types.ts`.
 */
export function getLivingStoriesState(state: GameState): LivingStoriesState {
  const existing = state.campLife?.stories16;
  if (validStoriesState(existing)) return existing;
  const created = emptyStoriesState();
  if (!state.campLife || state.campLife.version !== 1) {
    state.campLife = {
      version: 1,
      meals: [],
      facts: [],
      serial: 0,
      stories16: created,
    };
  } else {
    state.campLife.stories16 = created;
  }
  return created;
}

export function serializeLivingStoriesState(stories: LivingStoriesState): string {
  return JSON.stringify(stories);
}

export function deserializeLivingStoriesState(raw: string): LivingStoriesState | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!validStoriesState(parsed)) return null;
    for (const d of parsed.deferredIntents) {
      if (!d || typeof d.id !== 'string' || typeof d.ownerId !== 'string' || !Number.isFinite(d.resumeAfterSec)) {
        return null;
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

function findPawn(state: GameState, id?: string): Pawn | undefined {
  return id ? state.pawns.find((p) => p.id === id) : undefined;
}

function isAvailableHelper(state: GameState, p: Pawn): boolean {
  return (
    p.faction === 'colony' &&
    !p.dead &&
    !p.downed &&
    isAtCamp(p) &&
    !p.drafted &&
    !p.mentalBreakType &&
    p.mentalBreakUntil <= state.gameTime &&
    p.bleeding <= 0 &&
    p.hp >= p.maxHp * 0.55 &&
    p.rest >= 28 &&
    p.food >= 22 &&
    !CRITICAL_JOBS.has(p.job.type)
  );
}

function countForAmbition(pawn: Pawn, kind: AmbitionKind): { skill: SkillKey; count: number; target: number; title: string } {
  const ls = pawn.lifeStats;
  switch (kind) {
    case 'hearth_steward':
      return {
        skill: 'cooking',
        count: ls?.mealsCooked ?? 0,
        target: 6,
        title: 'Run a dependable colony hearth',
      };
    case 'clinic_lead':
      return {
        skill: 'medical',
        count: (ls?.patientsTended ?? 0) + (ls?.alliesRescued ?? 0),
        target: 3,
        title: 'Keep every settler alive through winter',
      };
    case 'frontier_pathfinder':
      return {
        skill: 'shooting',
        count: (ls?.expeditionsReturned ?? 0) + Math.floor((ls?.cropsHarvested ?? 0) / 3),
        target: 2,
        title: 'Chart safe frontier supply routes',
      };
    case 'civic_leadership':
      return {
        skill: 'intellectual',
        count: Math.floor((ls?.researchPoints ?? 0) / 25) + (ls?.structuresBuilt ?? 0),
        target: 5,
        title: 'Guide camp policy and housing',
      };
    case 'mentor_legacy':
      return {
        skill: 'intellectual',
        count: (pawn.memories?.filter((m) => m.kind === 'mentored').length ?? 0) + Math.floor((ls?.structuresBuilt ?? 0) / 2),
        target: 3,
        title: 'Pass craft mastery to the next generation',
      };
    case 'master_craft':
    default:
      return {
        skill: 'construction',
        count: (ls?.structuresBuilt ?? 0) + Math.floor((ls?.tilesMined ?? 0) / 2),
        target: 5,
        title: 'Build lasting shelter and workshops',
      };
  }
}

function inferAmbitionKind(pawn: Pawn): AmbitionKind {
  const prof = pawn.origin?.profession?.toLowerCase();
  if (prof === 'chef') return 'hearth_steward';
  if (prof === 'medic') return 'clinic_lead';
  if (prof === 'scout') return 'frontier_pathfinder';
  if (prof === 'scholar') return 'mentor_legacy';
  const topSkill = [...SKILL_KEYS].sort((a, b) => pawn.skills[b] - pawn.skills[a] || a.localeCompare(b))[0];
  if (topSkill === 'cooking') return 'hearth_steward';
  if (topSkill === 'medical') return 'clinic_lead';
  if (topSkill === 'shooting') return 'frontier_pathfinder';
  if (topSkill === 'intellectual') return pawn.isMayor ? 'civic_leadership' : 'mentor_legacy';
  return 'master_craft';
}

/**
 * Evaluates and updates a colonist's personal ambition from real simulation facts.
 * Tracks ambition friction when a colonist is forced off their craft or depleted.
 */
export function evaluateColonistAmbition(state: GameState, pawnId: string): AmbitionPlan | null {
  const pawn = findPawn(state, pawnId);
  if (!pawn || pawn.faction !== 'colony' || pawn.dead) return null;
  const stories = getLivingStoriesState(state);
  let plan = stories.ambitions[pawn.id];
  const kind = plan?.kind ?? inferAmbitionKind(pawn);
  const metrics = countForAmbition(pawn, kind);

  if (!plan) {
    plan = {
      id: `amb-${++stories.serial}`,
      pawnId: pawn.id,
      kind,
      title: pawn.origin?.ambition ? `${metrics.title} (${pawn.origin.ambition})` : metrics.title,
      targetSkill: metrics.skill,
      targetCount: metrics.target,
      currentCount: metrics.count,
      frictionLevel: 0,
      status: 'active',
      startedDay: state.day,
    };
    stories.ambitions[pawn.id] = plan;
  } else {
    plan.currentCount = metrics.count;
  }

  if (plan.status !== 'completed' && plan.currentCount >= plan.targetCount) {
    plan.status = 'completed';
    plan.completedDay = state.day;
    plan.frictionLevel = 0;
    plan.lastBlocker = undefined;
    addPawnMemory(state, pawn, {
      eventId: `${plan.id}-done`,
      kind: 'kept_promise',
      moodDelta: 6,
      opinionDelta: 0,
      summary: `Achieved my ambition: ${plan.title} on Day ${state.day}.`,
      durationSec: 12 * SECONDS_PER_DAY,
    });
    announce(state, {
      actor: pawn,
      category: 'house',
      title: 'Personal ambition achieved',
      text: `${pawn.name} completed "${plan.title}" (${plan.currentCount}/${plan.targetCount}).`,
      plan: `ambition-${plan.id}`,
    });
    return plan;
  }

  if (plan.status !== 'completed') {
    const strained = pawn.rest < 30 || pawn.mood < 40 || state.activeEdict === 'overtime';
    if (strained) {
      plan.frictionLevel = Math.min(100, plan.frictionLevel + 15);
      plan.lastBlocker =
        state.activeEdict === 'overtime'
          ? 'Overtime edict leaves no room for personal craft goals.'
          : pawn.rest < 30
            ? 'Exhaustion is stalling personal progress.'
            : 'Low morale is dampening initiative.';
      plan.status = plan.frictionLevel >= 30 ? 'strained' : 'active';
    } else {
      plan.frictionLevel = Math.max(0, plan.frictionLevel - 10);
      plan.lastBlocker = undefined;
      plan.status = 'active';
    }
  }

  return plan;
}

function checkResourcesAvailable(
  state: GameState,
  cost?: Partial<Record<SpendableResource, number>>
): { ok: boolean; missing?: string } {
  if (!cost) return { ok: true };
  const woodReserve = state.autonomy?.policy.reserve ?? 0;
  for (const [res, amt] of Object.entries(cost) as Array<[SpendableResource, number]>) {
    if (!amt || amt <= 0) continue;
    const stock = state.resources[res] ?? 0;
    const floor = res === 'wood' ? woodReserve : res === 'medicine' ? 1 : 0;
    if (stock - amt < floor) {
      return {
        ok: false,
        missing: `Need ${amt} ${res} while preserving reserve (have ${Math.floor(stock)}, floor ${floor}).`,
      };
    }
  }
  return { ok: true };
}

function findQualifiedBackup(
  state: GameState,
  request: FavorRequest,
  requester: Pawn,
  originalTarget: Pawn
): Pawn | undefined {
  if (request.allowBackupHandoff === false) return undefined;
  const candidates = state.pawns.filter(
    (p) =>
      p.id !== requester.id &&
      p.id !== originalTarget.id &&
      isAvailableHelper(state, p) &&
      getRelation(state, p.id, requester.id).opinion > -15
  );
  if (candidates.length === 0) return undefined;
  candidates.sort((a, b) => {
    const scoreA =
      getRelation(state, a.id, requester.id).opinion +
      (a.owedLifeTo === requester.id ? 40 : 0) +
      a.rest * 0.4;
    const scoreB =
      getRelation(state, b.id, requester.id).opinion +
      (b.owedLifeTo === requester.id ? 40 : 0) +
      b.rest * 0.4;
    return scoreB - scoreA || a.id.localeCompare(b.id);
  });
  return candidates[0];
}

/**
 * Pure deterministic evaluation of a social favor/delegation request against
 * real colonist state (busy treating patient, exhaustion, rivalry, stock reserve,
 * and backup availability). Does not mutate state.
 */
export function evaluateFavorRequest(state: GameState, request: FavorRequest): RequestEvaluation {
  const requester = findPawn(state, request.requesterId);
  const target = findPawn(state, request.targetId);

  const zeroCost: MeasuredDecisionCost = {
    restDeltaExecutor: 0,
    restDeltaRequester: 0,
    opinionDeltaTarget: 0,
    opinionDeltaBackup: 0,
    timeSec: 0,
    resourcesSpent: {},
  };

  if (!requester || !target || requester.dead) {
    return {
      requestId: request.id,
      outcome: 'refused_exhausted_or_unfit',
      deciderId: request.targetId,
      blockerReason: 'Requester or target is no longer in the colony.',
      why: 'Cannot process a request for an absent colonist.',
      alternative: 'Cancel request.',
      measuredCost: zeroCost,
      createsDeferredIntent: false,
    };
  }

  // 1. Check resource availability honestly (no free stock)
  const stockCheck = checkResourcesAvailable(state, request.resourceCost);
  if (!stockCheck.ok) {
    return {
      requestId: request.id,
      outcome: 'refused_insufficient_stock',
      deciderId: target.id,
      blockerReason: stockCheck.missing,
      why: stockCheck.missing ?? 'Colony reserves cannot cover this request.',
      alternative: 'Defer until supplies are replenished.',
      measuredCost: {
        ...zeroCost,
        restDeltaRequester: -2,
        opinionDeltaTarget: -1,
      },
      createsDeferredIntent: true,
    };
  }

  // 2. Check critical emergency work on target (e.g., Lina treating a patient!)
  const targetBusyCritical =
    !target.dead &&
    isAtCamp(target) &&
    (CRITICAL_JOBS.has(target.job.type) || target.drafted);

  if (targetBusyCritical) {
    const patient = target.job.targetId ? findPawn(state, target.job.targetId) : undefined;
    const criticalDetail =
      target.job.type === 'tend' || target.job.type === 'rescue'
        ? patient
          ? `${target.name} is treating ${patient.name} (patient care outranks watch favors).`
          : `${target.name} is performing emergency medical care.`
        : target.job.type === 'firefight'
          ? `${target.name} is fighting an active fire.`
          : `${target.name} is locked on active defense duty.`;

    const backup = findQualifiedBackup(state, request, requester, target);
    if (backup) {
      return {
        requestId: request.id,
        outcome: 'delegated_to_backup',
        deciderId: target.id,
        executorId: backup.id,
        backupId: backup.id,
        blockerReason: criticalDetail,
        why: `${criticalDetail} Handed off to backup ${backup.name}.`,
        alternative: `Wait for ${target.name} to finish critical duty.`,
        measuredCost: {
          restDeltaExecutor: -request.restCost,
          restDeltaRequester: Math.max(2, Math.round(request.restCost * 0.6)),
          opinionDeltaTarget: 0,
          opinionDeltaBackup: 4,
          timeSec: request.timeCostSec + 4,
          resourcesSpent: { ...(request.resourceCost ?? {}) },
        },
        createsDeferredIntent: false,
      };
    }

    return {
      requestId: request.id,
      outcome: 'refused_busy_critical',
      deciderId: target.id,
      blockerReason: criticalDetail,
      why: `${criticalDetail} No backup was free; ${requester.name} deferred the intent to retry later.`,
      alternative: 'Pull the medic off triage (rejected by safety priority).',
      measuredCost: {
        restDeltaExecutor: 0,
        restDeltaRequester: -3,
        opinionDeltaTarget: 0,
        opinionDeltaBackup: 0,
        timeSec: 0,
        resourcesSpent: {},
      },
      createsDeferredIntent: true,
    };
  }

  // 3. Check if target is dead, away, downed, or too exhausted/injured
  if (!isAvailableHelper(state, target)) {
    const reason = target.dead
      ? `${target.name} is deceased.`
      : !isAtCamp(target)
        ? `${target.name} is away on expedition.`
        : target.downed || target.bleeding > 0 || target.hp < target.maxHp * 0.55
          ? `${target.name} is wounded and needs recovery.`
          : `${target.name} is too exhausted (${Math.round(target.rest)}% rest) to cover another shift.`;

    const backup = findQualifiedBackup(state, request, requester, target);
    if (backup) {
      return {
        requestId: request.id,
        outcome: 'delegated_to_backup',
        deciderId: target.id,
        executorId: backup.id,
        backupId: backup.id,
        blockerReason: reason,
        why: `${reason} Backup ${backup.name} stepped in to cover.`,
        alternative: `Leave ${requester.name} without help.`,
        measuredCost: {
          restDeltaExecutor: -request.restCost,
          restDeltaRequester: Math.max(2, Math.round(request.restCost * 0.6)),
          opinionDeltaTarget: 0,
          opinionDeltaBackup: 4,
          timeSec: request.timeCostSec + 3,
          resourcesSpent: { ...(request.resourceCost ?? {}) },
        },
        createsDeferredIntent: false,
      };
    }

    return {
      requestId: request.id,
      outcome: 'refused_exhausted_or_unfit',
      deciderId: target.id,
      blockerReason: reason,
      why: `${reason} Deferred until ${target.name} recovers or a backup is free.`,
      alternative: 'Push an exhausted settler into collapse.',
      measuredCost: {
        restDeltaExecutor: 0,
        restDeltaRequester: -3,
        opinionDeltaTarget: -1,
        opinionDeltaBackup: 0,
        timeSec: 0,
        resourcesSpent: {},
      },
      createsDeferredIntent: true,
    };
  }

  // 4. Check relationship / rivalry refusal (unless target owes requester their life!)
  const rel = getRelation(state, target.id, requester.id);
  const owesLife = target.owedLifeTo === requester.id;
  if (!owesLife && (rel.status === 'rival' || rel.opinion <= -20)) {
    const reason = `${target.name} refused ${requester.name}'s request due to rivalry (opinion ${rel.opinion}).`;
    const backup = findQualifiedBackup(state, request, requester, target);
    if (backup) {
      return {
        requestId: request.id,
        outcome: 'delegated_to_backup',
        deciderId: target.id,
        executorId: backup.id,
        backupId: backup.id,
        blockerReason: reason,
        why: `${reason} ${backup.name} stepped in to avoid leaving the post open.`,
        alternative: `Force ${target.name} and worsen camp friction.`,
        measuredCost: {
          restDeltaExecutor: -(request.restCost + 2),
          restDeltaRequester: Math.max(1, Math.round(request.restCost * 0.5)),
          opinionDeltaTarget: -6,
          opinionDeltaBackup: 5,
          timeSec: request.timeCostSec + 5,
          resourcesSpent: { ...(request.resourceCost ?? {}) },
        },
        createsDeferredIntent: false,
      };
    }

    return {
      requestId: request.id,
      outcome: 'refused_rival_or_cost',
      deciderId: target.id,
      blockerReason: reason,
      why: `${reason} No backup was free; ${requester.name} must carry the cost and revisit later.`,
      alternative: 'Spend personal rest to handle the task alone.',
      measuredCost: {
        restDeltaExecutor: 0,
        restDeltaRequester: -4,
        opinionDeltaTarget: -6,
        opinionDeltaBackup: 0,
        timeSec: 0,
        resourcesSpent: {},
      },
      createsDeferredIntent: true,
    };
  }

  // 5. Direct acceptance!
  const why = owesLife
    ? `${target.name} owes ${requester.name} a life debt and took the shift immediately.`
    : `${target.name} is free (${Math.round(target.rest)}% rest) and agreed to help ${requester.name}.`;

  return {
    requestId: request.id,
    outcome: 'accepted_direct',
    deciderId: target.id,
    executorId: target.id,
    why,
    alternative: `Decline and keep ${request.restCost} rest for personal tasks.`,
    measuredCost: {
      restDeltaExecutor: -request.restCost,
      restDeltaRequester: Math.max(2, Math.round(request.restCost * 0.7)),
      opinionDeltaTarget: owesLife ? 8 : 5,
      opinionDeltaBackup: 0,
      timeSec: request.timeCostSec,
      resourcesSpent: { ...(request.resourceCost ?? {}) },
    },
    createsDeferredIntent: false,
  };
}

/**
 * Commits a favor/delegation decision once (idempotent per `request.id`),
 * applies real resource/rest/opinion/memory costs, and registers a returning
 * DeferredIntent whenever the request had to be refused or deferred.
 */
export function commitFavorRequest(state: GameState, request: FavorRequest): RequestEvaluation {
  const stories = getLivingStoriesState(state);
  const existing = stories.resolutions.find((r) => r.requestId === request.id);
  if (existing) return existing;

  const evaluation = evaluateFavorRequest(state, request);
  const requester = findPawn(state, request.requesterId);
  const target = findPawn(state, request.targetId);
  const executor = findPawn(state, evaluation.executorId);
  const backup = findPawn(state, evaluation.backupId);

  // Spend real resources once
  for (const [res, amt] of Object.entries(evaluation.measuredCost.resourcesSpent) as Array<
    [SpendableResource, number]
  >) {
    if (amt && amt > 0) {
      state.resources[res] = Math.max(0, state.resources[res] - amt);
    }
  }

  // Apply real rest & opinion deltas
  if (executor && evaluation.measuredCost.restDeltaExecutor !== 0) {
    executor.rest = Math.max(5, Math.min(100, executor.rest + evaluation.measuredCost.restDeltaExecutor));
  }
  if (requester && evaluation.measuredCost.restDeltaRequester !== 0) {
    requester.rest = Math.max(5, Math.min(100, requester.rest + evaluation.measuredCost.restDeltaRequester));
  }
  if (requester && target && evaluation.measuredCost.opinionDeltaTarget !== 0) {
    adjustRelation(state, requester.id, target.id, evaluation.measuredCost.opinionDeltaTarget, true);
  }
  if (requester && backup && evaluation.measuredCost.opinionDeltaBackup !== 0) {
    adjustRelation(state, requester.id, backup.id, evaluation.measuredCost.opinionDeltaBackup, true);
  }

  // Apply visible job/bubble/memory/news effects
  if (evaluation.outcome === 'accepted_direct' && executor && requester) {
    executor.job = {
      ...executor.job,
      label:
        request.kind === 'cover_watch_for_kin_signal'
          ? `Keeping watch for ${requester.name}`
          : request.kind === 'yield_last_bed'
            ? `Yielded bunk to ${requester.name}`
            : `Helping ${requester.name}`,
    };
    setSpeechBubble(executor, '🤝', state.gameTime, 4.5, `I've got you, ${requester.name}.`);
    setSpeechBubble(requester, '♥', state.gameTime, 4.5, `Thank you, ${executor.name}.`);
    addPawnMemory(state, requester, {
      eventId: `favor16-${request.id}`,
      kind: 'reciprocity',
      otherId: executor.id,
      otherName: executor.name,
      moodDelta: 4,
      opinionDelta: 3,
      summary: `${executor.name} stepped up: ${request.contextReason}`,
      durationSec: 12 * SECONDS_PER_DAY,
    });
    announce(state, {
      actor: executor,
      other: requester,
      category: 'house',
      title: 'A favor answered',
      text: evaluation.why,
      plan: `favor16-${request.id}`,
    });
    emitLiving(state, {
      kind: 'decision',
      choice: evaluation.outcome,
      actor: executor.id,
      other: requester.id,
      plan: `favor-${request.id}`,
      text: evaluation.why,
      why: evaluation.why,
      alternative: evaluation.alternative,
      x: executor.x,
      y: executor.y,
    });
  } else if (evaluation.outcome === 'delegated_to_backup' && backup && requester && target) {
    backup.job = {
      ...backup.job,
      label: `Backup shift for ${requester.name}`,
    };
    setSpeechBubble(target, '!', state.gameTime, 4, `Can't leave now.`);
    setSpeechBubble(backup, '🤝', state.gameTime, 4.5, `I'll cover for ${target.name}.`);
    addPawnMemory(state, requester, {
      eventId: `favor16-backup-${request.id}`,
      kind: 'reciprocity',
      otherId: backup.id,
      otherName: backup.name,
      moodDelta: 3,
      opinionDelta: 4,
      summary: `${target.name} could not step away, so ${backup.name} covered for me.`,
      durationSec: 12 * SECONDS_PER_DAY,
    });
    announce(state, {
      actor: backup,
      other: requester,
      category: 'house',
      title: 'Backup handoff',
      text: evaluation.why,
      plan: `favor16-${request.id}`,
    });
    emitLiving(state, {
      kind: 'decision',
      choice: evaluation.outcome,
      actor: backup.id,
      other: requester.id,
      plan: `favor-${request.id}`,
      text: evaluation.why,
      why: evaluation.why,
      alternative: evaluation.alternative,
      x: backup.x,
      y: backup.y,
    });
  } else if (evaluation.createsDeferredIntent && requester && target) {
    const resumeDelay = Math.max(5, request.resumeDelaySec ?? 15);
    const expiryWindow = Math.max(resumeDelay + 30, request.expiryWindowSec ?? 360);
    const deferred: DeferredIntent = {
      id: `def-${++stories.serial}`,
      requestId: request.id,
      kind: request.kind,
      ownerId: requester.id,
      originalTargetId: target.id,
      reasonDeferred: evaluation.blockerReason ?? evaluation.why,
      createdAt: state.gameTime,
      resumeAfterSec: state.gameTime + resumeDelay,
      expiresAtSec: state.gameTime + expiryWindow,
      restCost: request.restCost,
      timeCostSec: request.timeCostSec,
      status: 'waiting',
    };
    evaluation.deferredIntent = deferred;
    stories.deferredIntents.push(deferred);
    setSpeechBubble(target, '!', state.gameTime, 4, 'Not now.');
    setSpeechBubble(requester, '…', state.gameTime, 4.5, `I'll ask again later.`);
    addPawnMemory(state, requester, {
      eventId: `favor16-defer-${request.id}`,
      kind: evaluation.outcome === 'refused_rival_or_cost' ? 'insult' : 'chat',
      otherId: target.id,
      otherName: target.name,
      moodDelta: evaluation.outcome === 'refused_rival_or_cost' ? -3 : -1,
      opinionDelta: 0,
      summary: `${target.name} declined my request (${deferred.reasonDeferred}). I kept the intent for later.`,
      durationSec: 8 * SECONDS_PER_DAY,
    });
    announce(state, {
      actor: target,
      other: requester,
      category: 'house',
      title: 'Request deferred',
      text: evaluation.why,
      plan: `favor16-${request.id}`,
    });
    emitLiving(state, {
      kind: 'decision',
      choice: evaluation.outcome,
      actor: target.id,
      other: requester.id,
      plan: `favor-${request.id}`,
      text: evaluation.why,
      why: evaluation.why,
      alternative: evaluation.alternative,
      x: target.x,
      y: target.y,
    });
  }

  stories.committedRequestIds.push(request.id);
  stories.resolutions.unshift(evaluation);
  if (stories.resolutions.length > 36) stories.resolutions.length = 36;
  return evaluation;
}

/**
 * Evaluates waiting DeferredIntents so old intentions visibly return once the
 * original helper finishes critical duty (or hand off to a backup / self-resolve at cost).
 */
export function stepDeferredIntents(state: GameState): DeferredIntent[] {
  const stories = getLivingStoriesState(state);
  const resolvedNow: DeferredIntent[] = [];

  for (const intent of stories.deferredIntents) {
    if (intent.status !== 'waiting') continue;
    if (state.gameTime < intent.resumeAfterSec) continue;

    const owner = findPawn(state, intent.ownerId);
    const original = findPawn(state, intent.originalTargetId);

    if (!owner || owner.dead || !isAtCamp(owner)) {
      intent.status = 'expired';
      intent.resolvedAt = state.gameTime;
      intent.resolutionNote = 'Original requester is no longer at camp.';
      resolvedNow.push(intent);
      continue;
    }

    // 1. Original target is now available and not hostile -> returns to fulfill!
    if (
      original &&
      isAvailableHelper(state, original) &&
      (getRelation(state, original.id, owner.id).opinion > -20 || original.owedLifeTo === owner.id)
    ) {
      original.rest = Math.max(5, original.rest - intent.restCost);
      owner.rest = Math.min(100, owner.rest + Math.max(2, Math.round(intent.restCost * 0.7)));
      adjustRelation(state, owner.id, original.id, 6, true);
      intent.status = 'resumed_by_original';
      intent.resolvedAt = state.gameTime;
      intent.resolvedById = original.id;
      intent.resolutionNote = `${original.name} returned after finishing prior duty and covered ${owner.name}'s deferred request.`;
      setSpeechBubble(original, '🤝', state.gameTime, 4.5, `I'm free now, ${owner.name}.`);
      addPawnMemory(state, owner, {
        eventId: `return-${intent.id}`,
        kind: 'kept_promise',
        otherId: original.id,
        otherName: original.name,
        moodDelta: 5,
        opinionDelta: 4,
        summary: intent.resolutionNote,
        durationSec: 12 * SECONDS_PER_DAY,
      });
      announce(state, {
        actor: original,
        other: owner,
        category: 'house',
        title: 'A deferred intent returns',
        text: intent.resolutionNote,
        plan: `favor16-return-${intent.id}`,
      });
      emitLiving(state, {
        kind: 'effect',
        action: 'promise',
        actor: original.id,
        other: owner.id,
        plan: `favor-${intent.requestId}`,
        text: intent.resolutionNote,
        x: original.x,
        y: original.y,
      });
      resolvedNow.push(intent);
      continue;
    }

    // 2. Otherwise try an available backup colonist
    const backup = state.pawns
      .filter(
        (p) =>
          p.id !== owner.id &&
          p.id !== intent.originalTargetId &&
          isAvailableHelper(state, p) &&
          getRelation(state, p.id, owner.id).opinion > -15
      )
      .sort(
        (a, b) =>
          getRelation(state, b.id, owner.id).opinion - getRelation(state, a.id, owner.id).opinion ||
          b.rest - a.rest ||
          a.id.localeCompare(b.id)
      )[0];

    if (backup) {
      backup.rest = Math.max(5, backup.rest - intent.restCost);
      owner.rest = Math.min(100, owner.rest + Math.max(2, Math.round(intent.restCost * 0.6)));
      adjustRelation(state, owner.id, backup.id, 5, true);
      intent.status = 'resumed_by_backup';
      intent.resolvedAt = state.gameTime;
      intent.resolvedById = backup.id;
      intent.backupAttemptedId = backup.id;
      intent.resolutionNote = `${backup.name} picked up ${owner.name}'s deferred request while ${original?.name ?? 'the original helper'} remained unavailable.`;
      announce(state, {
        actor: backup,
        other: owner,
        category: 'house',
        title: 'Backup picked up deferred shift',
        text: intent.resolutionNote,
        plan: `favor16-return-${intent.id}`,
      });
      resolvedNow.push(intent);
      continue;
    }

    // 3. Past expiry -> owner handles it themselves at extra personal cost
    if (state.gameTime >= intent.expiresAtSec) {
      owner.rest = Math.max(5, owner.rest - Math.max(4, Math.round(intent.restCost * 0.75)));
      intent.status = 'self_resolved';
      intent.resolvedAt = state.gameTime;
      intent.resolvedById = owner.id;
      intent.resolutionNote = `${owner.name} handled the deferred task alone after no helper became free (extra fatigue cost).`;
      addPawnMemory(state, owner, {
        eventId: `self-${intent.id}`,
        kind: 'chat',
        moodDelta: -2,
        opinionDelta: 0,
        summary: intent.resolutionNote,
        durationSec: 6 * SECONDS_PER_DAY,
      });
      resolvedNow.push(intent);
    }
  }

  return resolvedNow;
}

/**
 * Evaluates a transparent multi-candidate Leadership Succession Debate when a
 * colony leader dies, retires, departs on expedition, or leaves a vacancy.
 */
export function evaluateLeadershipSuccessionDebate(
  state: GameState,
  trigger: SuccessionDebate['trigger'] = 'vacancy',
  formerLeaderId?: string
): SuccessionDebate | null {
  const livingAdults = state.pawns
    .filter(
      (p) =>
        p.faction === 'colony' &&
        !p.dead &&
        isAtCamp(p) &&
        !p.isYouth &&
        (p.age == null || p.age >= 18) &&
        p.id !== formerLeaderId
    )
    .sort((a, b) => a.id.localeCompare(b.id));

  if (livingAdults.length < 2) return null;

  const stories = getLivingStoriesState(state);
  const former = findPawn(state, formerLeaderId ?? state.mayorId ?? undefined);
  const endorsedHeirId = state.civicLife?.heir?.id;

  const candidates: SuccessionCandidateScore[] = livingAdults.map((cand) => {
    const ls = cand.lifeStats;
    const skillSum =
      cand.skills.intellectual +
      cand.skills.construction +
      cand.skills.medical +
      cand.skills.cooking +
      cand.skills.shooting;
    const serviceWork =
      (ls?.structuresBuilt ?? 0) * 2 +
      (ls?.patientsTended ?? 0) * 4 +
      (ls?.alliesRescued ?? 0) * 6 +
      (ls?.mealsCooked ?? 0) * 1.5 +
      Math.floor((ls?.researchPoints ?? 0) / 20);
    const competenceScore = Math.round(skillSum * 0.8 + serviceWork);

    const peerOps = livingAdults
      .filter((v) => v.id !== cand.id)
      .map((v) => getRelation(state, v.id, cand.id).opinion);
    const avgTrust = peerOps.length > 0 ? peerOps.reduce((a, b) => a + b, 0) / peerOps.length : 0;
    const trustScore = Math.round(avgTrust * 0.6);

    const legacyScore =
      (endorsedHeirId === cand.id ? 14 : 0) +
      (former && cand.familyIds?.includes(former.id) ? 6 : 0) +
      livingAdults.filter((v) => v.owedLifeTo === cand.id).length * 10 +
      (cand.trait === 'Kind' || cand.trait === 'Socialite' ? 4 : 0);

    const brokenRecently = (cand.promiseBrokenAtDay ?? -99) >= state.day - 5 ? 14 : 0;
    const lowMoodPenalty = cand.mood < 35 ? 6 : 0;
    const injuryPenalty = cand.downed || cand.hp < cand.maxHp * 0.6 ? 10 : 0;
    const penaltyScore = brokenRecently + lowMoodPenalty + injuryPenalty;

    const totalScore = competenceScore + trustScore + legacyScore - penaltyScore;
    const pitch =
      endorsedHeirId === cand.id
        ? `${cand.name} holds the prior heir endorsement and ${competenceScore} service merit.`
        : `${cand.name} brings ${competenceScore} proven service merit and ${Math.round(avgTrust)} peer trust.`;

    return {
      pawnId: cand.id,
      pawnName: cand.name,
      competenceScore,
      trustScore,
      legacyScore,
      penaltyScore,
      totalScore,
      votes: 0,
      pitch,
    };
  });

  // Each adult voter picks their preferred candidate transparently
  const ballots: SuccessionBallot[] = [];
  for (const voter of livingAdults) {
    const ranked = [...candidates].sort((a, b) => {
      const bonusA =
        (a.pawnId === voter.id ? 4 : getRelation(state, voter.id, a.pawnId).opinion * 0.7) +
        (voter.owedLifeTo === a.pawnId ? 25 : 0);
      const bonusB =
        (b.pawnId === voter.id ? 4 : getRelation(state, voter.id, b.pawnId).opinion * 0.7) +
        (voter.owedLifeTo === b.pawnId ? 25 : 0);
      return b.totalScore + bonusB - (a.totalScore + bonusA) || a.pawnId.localeCompare(b.pawnId);
    });
    const pick = ranked[0];
    pick.votes += 1;
    const op = voter.id === pick.pawnId ? 0 : getRelation(state, voter.id, pick.pawnId).opinion;
    const reason =
      voter.owedLifeTo === pick.pawnId
        ? `${voter.name} backed ${pick.pawnName} out of a life debt and proven steadiness.`
        : voter.id === pick.pawnId
          ? `${voter.name} stepped forward citing ${pick.competenceScore} camp service merit.`
          : `${voter.name} backed ${pick.pawnName} (opinion ${op}, score ${pick.totalScore}).`;
    ballots.push({
      voterId: voter.id,
      voterName: voter.name,
      candidateId: pick.pawnId,
      reason,
    });
  }

  candidates.sort(
    (a, b) => b.votes - a.votes || b.totalScore - a.totalScore || a.pawnId.localeCompare(b.pawnId)
  );
  const winner = candidates[0];
  const runnerUp = candidates[1];
  const margin = winner && runnerUp ? winner.votes - runnerUp.votes : winner?.votes ?? 0;
  const contested = !!runnerUp && (margin <= 1 || Math.abs(winner.totalScore - runnerUp.totalScore) <= 10);

  const triggerText =
    trigger === 'leader_died'
      ? `${former?.name ?? 'The former leader'} fell`
      : trigger === 'leader_retired'
        ? `${former?.name ?? 'The former leader'} stepped down`
        : trigger === 'leader_away'
          ? `${former?.name ?? 'The mayor'} left on an expedition`
          : 'Leadership is vacant';

  const debateLines: string[] = [
    `${triggerText}; ${livingAdults.length} settlers met to weigh succession.`,
    winner.pitch,
  ];
  if (runnerUp) {
    debateLines.push(
      contested
        ? `${runnerUp.pawnName} contested closely (${runnerUp.votes} vs ${winner.votes} votes, score ${runnerUp.totalScore}).`
        : `${runnerUp.pawnName} trailed with ${runnerUp.votes} votes and yielded the floor.`
    );
  }

  const debate: SuccessionDebate = {
    id: `succ-${++stories.serial}`,
    day: state.day,
    trigger,
    formerLeaderId: former?.id,
    formerLeaderName: former?.name,
    candidates,
    ballots,
    winnerId: winner?.pawnId,
    runnerUpId: runnerUp?.pawnId,
    contested,
    margin,
    debateLines,
  };
  stories.successionDebates.unshift(debate);
  if (stories.successionDebates.length > 16) stories.successionDebates.length = 16;
  return debate;
}

/**
 * Resolves a SuccessionDebate into an actual leadership transition with real
 * relationship/ambition consequences and chronicle records.
 */
export function resolveSuccessionDebate(
  state: GameState,
  debateId: string,
  mode: 'election' | 'steward_interim' | 'council_compromise' = 'election'
): { ok: boolean; leaderId?: string; summary: string } {
  const stories = getLivingStoriesState(state);
  const debate = stories.successionDebates.find((d) => d.id === debateId);
  if (!debate || !debate.winnerId) {
    return { ok: false, summary: 'Succession debate not found.' };
  }
  if (debate.resolvedMode) {
    return { ok: false, leaderId: debate.winnerId, summary: 'Debate already resolved.' };
  }

  const winner = findPawn(state, debate.winnerId);
  const runnerUp = findPawn(state, debate.runnerUpId);
  if (!winner || winner.dead) {
    return { ok: false, summary: 'Leading candidate is no longer alive.' };
  }

  debate.resolvedMode = mode;

  if (mode === 'election') {
    for (const p of state.pawns) p.isMayor = false;
    winner.isMayor = true;
    state.mayorId = winner.id;
    state.mayorHistory ??= [];
    state.mayorHistory.push({
      pawnId: winner.id,
      name: winner.name,
      electedDay: state.day,
    });
    if (debate.contested && runnerUp && !runnerUp.dead) {
      adjustRelation(state, runnerUp.id, winner.id, -5, false);
      const amb = evaluateColonistAmbition(state, runnerUp.id);
      if (amb) amb.frictionLevel = Math.min(100, amb.frictionLevel + 20);
      addPawnMemory(state, runnerUp, {
        eventId: `${debate.id}-contested`,
        kind: 'chat',
        otherId: winner.id,
        otherName: winner.name,
        moodDelta: -2,
        opinionDelta: -4,
        summary: `Lost a close succession vote to ${winner.name} on Day ${state.day}; watching their decisions closely.`,
        durationSec: 12 * SECONDS_PER_DAY,
      });
    }
    debate.resolutionSummary = `${winner.name} was elected leader (${debate.candidates[0].votes} votes${debate.contested && runnerUp ? `, contested by ${runnerUp.name}` : ''}).`;
  } else if (mode === 'council_compromise' && runnerUp && !runnerUp.dead) {
    for (const p of state.pawns) p.isMayor = false;
    winner.isMayor = true;
    state.mayorId = winner.id;
    state.mayorHistory ??= [];
    state.mayorHistory.push({
      pawnId: winner.id,
      name: winner.name,
      electedDay: state.day,
    });
    adjustRelation(state, winner.id, runnerUp.id, 6, true);
    debate.resolutionSummary = `${winner.name} took office under a power-sharing compromise with ${runnerUp.name} (+6 mutual trust).`;
  } else {
    debate.resolutionSummary = `${winner.name} stepped in as interim steward while the former office remains held.`;
  }

  announce(state, {
    actor: winner,
    other: runnerUp,
    category: 'house',
    title: 'Succession settled',
    text: debate.resolutionSummary,
    plan: `house-${debate.id}`,
  });
  emitLiving(state, {
    kind: 'decision',
    action: 'succession',
    choice: mode,
    actor: winner.id,
    other: runnerUp?.id,
    plan: `house-${debate.id}`,
    text: debate.resolutionSummary,
    why: debate.debateLines[0],
    alternative: mode === 'election' ? 'Share authority with runner-up.' : 'Hold a winner-take-all vote.',
    x: winner.x,
    y: winner.y,
  });

  return { ok: true, leaderId: winner.id, summary: debate.resolutionSummary };
}

/**
 * Deterministic paired-scenario causality harness (PENYELESAIAN.md 1.6.0):
 * Clones a base GameState, mutates exactly ONE variable in the variant clone,
 * runs the identical decision logic on both, and reports whether the outcome changed.
 */
export function comparePairedScenarios<T>(
  baseState: GameState,
  changedVariable: string,
  mutateVariant: (variant: GameState) => void,
  evaluate: (state: GameState) => T,
  sameDecision: (a: T, b: T) => boolean
): PairedCausalityComparison<T> {
  const baselineCopy = structuredClone(baseState);
  const variantCopy = structuredClone(baseState);
  mutateVariant(variantCopy);

  const baseline = evaluate(baselineCopy);
  const variant = evaluate(variantCopy);
  const decisionChanged = !sameDecision(baseline, variant);

  return {
    changedVariable,
    baseline,
    variant,
    decisionChanged,
    summary: decisionChanged
      ? `Changing "${changedVariable}" produced a distinct deterministic decision and outcome.`
      : `Changing "${changedVariable}" yielded the same decision.`,
  };
}

/**
 * Helper to inspect colony structural readiness for ambitions & succession UI.
 */
export function summarizeColonyLivingStories(state: GameState): {
  activeAmbitions: number;
  strainedAmbitions: number;
  waitingDeferredIntents: number;
  resumedIntents: number;
  successionDebates: number;
  structuresAvailable: number;
} {
  const stories = getLivingStoriesState(state);
  const ambList = Object.values(stories.ambitions);
  const idx = getColonyIndex(state);
  const structuresAvailable = Object.values(idx.structureCounts).reduce(
    (sum, n) => sum + (n ?? 0),
    0
  );
  return {
    activeAmbitions: ambList.filter((a) => a.status === 'active').length,
    strainedAmbitions: ambList.filter((a) => a.status === 'strained').length,
    waitingDeferredIntents: stories.deferredIntents.filter((d) => d.status === 'waiting').length,
    resumedIntents: stories.deferredIntents.filter(
      (d) => d.status === 'resumed_by_original' || d.status === 'resumed_by_backup'
    ).length,
    successionDebates: stories.successionDebates.length,
    structuresAvailable,
  };
}

interface StoryletCandidate {
  templateId: StoryletTemplateId;
  title: string;
  vignette: string;
  actorA: Pawn;
  actorB: Pawn;
  bondArchetype: BondArchetype;
  score: number;
  apply: () => string;
}

/**
 * Wildermyth-inspired Score-Function Storylet Director:
 * Evaluates live colony bonds, 8-vector personalities, stress, and secrets to fire at most
 * `maxPerSeason` (default 2) concise micro-vignettes per season with role-appropriate actors
 * and zero popup spam or repeated forbidden beats.
 */
export function stepStoryletDirector(
  state: GameState,
  options?: { maxPerSeason?: number; minScore?: number; minCooldownDays?: number }
): StoryletDirectorResult {
  const maxPerSeason = Math.max(1, Math.min(3, Math.round(options?.maxPerSeason ?? 2)));
  const minScore = options?.minScore ?? 45;
  const minCooldownDays = Math.max(0, Math.round(options?.minCooldownDays ?? 0));
  const seasonKey = `${state.year}:${state.season}`;
  const stories = getLivingStoriesState(state);
  if (!Array.isArray(stories.firedStorylets)) stories.firedStorylets = [];
  if (!stories.storyletCountBySeason || typeof stories.storyletCountBySeason !== 'object') {
    stories.storyletCountBySeason = {};
  }

  const seasonCount = stories.storyletCountBySeason[seasonKey] ?? 0;
  if (seasonCount >= maxPerSeason) {
    return {
      fired: false,
      reason: 'season_cap_reached',
      seasonKey,
      seasonCount,
      maxPerSeason,
    };
  }

  if (minCooldownDays > 0 && stories.firedStorylets.length > 0) {
    const lastFired = stories.firedStorylets[stories.firedStorylets.length - 1];
    if (lastFired && state.day - lastFired.day < minCooldownDays) {
      return {
        fired: false,
        reason: 'global_cooldown_active',
        seasonKey,
        seasonCount,
        maxPerSeason,
      };
    }
  }

  const actors = state.pawns
    .filter(
      (p) => p.faction === 'colony' && !p.dead && !p.downed && isAtCamp(p) && !p.mentalBreakType
    )
    .sort((a, b) => a.id.localeCompare(b.id));
  if (actors.length < 2) {
    return {
      fired: false,
      reason: 'insufficient_actors',
      seasonKey,
      seasonCount,
      maxPerSeason,
    };
  }

  const wasFiredRecently = (templateId: StoryletTemplateId, aId: string, bId: string): boolean => {
    const pairKey = [aId, bId].sort().join('|');
    return stories.firedStorylets!.some((rec) => {
      if (rec.templateId !== templateId) return false;
      const recKey = [...rec.actorIds].sort().join('|');
      if (recKey === pairKey) return true;
      return state.day - rec.day < 8;
    });
  };

  const legacySecrets = (
    state as GameState & {
      societyLegacy16?: {
        secrets?: Array<{
          id: string;
          subjectId: string;
          kind: string;
          summary: string;
          severity: number;
          holderIds: string[];
          revealedPublicly?: boolean;
        }>;
      };
    }
  ).societyLegacy16?.secrets ?? [];

  const candidates: StoryletCandidate[] = [];

  for (let i = 0; i < actors.length; i++) {
    for (let j = i + 1; j < actors.length; j++) {
      const a = actors[i];
      const b = actors[j];
      const va = getPersonalityVectors(a);
      const vb = getPersonalityVectors(b);
      const bond = evaluateBondArchetype(state, a, b);

      // 1. Quiet Hearth Vow (Lovers; forbids Callous/Abrasive hostility)
      if (
        bond.archetype === 'lovers' &&
        bond.opinion >= 45 &&
        !wasFiredRecently('quiet_hearth_vow', a.id, b.id)
      ) {
        const score = 55 + bond.level * 10 + Math.max(0, (va.compassion + vb.compassion) * 0.12);
        candidates.push({
          templateId: 'quiet_hearth_vow',
          title: `Quiet Vow: ${a.name} & ${b.name}`,
          vignette: `${a.name} and ${b.name} lingered by the dying embers, trading quiet promises to survive the frontier together.`,
          actorA: a,
          actorB: b,
          bondArchetype: 'lovers',
          score,
          apply: () => {
            adjustRelation(state, a.id, b.id, 8, true);
            if (a.psych) a.psych.stress = Math.max(0, a.psych.stress - 18);
            if (b.psych) b.psych.stress = Math.max(0, b.psych.stress - 18);
            addPawnMemory(state, a, {
              kind: 'romance',
              otherId: b.id,
              otherName: b.name,
              moodDelta: 8,
              opinionDelta: 0,
              summary: `Shared a quiet hearthside vow with ${b.name} during ${state.season}.`,
            });
            setSpeechBubble(a, '❤️', state.gameTime, 4.5, 'Always.');
            setSpeechBubble(b, '❤️', state.gameTime, 4.5, 'Always.');
            return '+8 Mutual Opinion, -18 Stress each';
          },
        });
      }

      // 2. Rival Forge Wager (Sworn Rivals; forbids Kind-only non-competitive pairs)
      if (
        bond.archetype === 'sworn_rivals' &&
        (va.ambition > -20 || vb.ambition > -20) &&
        !wasFiredRecently('rival_forge_wager', a.id, b.id)
      ) {
        const score = 52 + bond.level * 11 + Math.max(0, (va.ambition + vb.ambition) * 0.14);
        candidates.push({
          templateId: 'rival_forge_wager',
          title: `Rival Wager: ${a.name} vs ${b.name}`,
          vignette: `${a.name} challenged ${b.name} to outwork each other before dusk—bitter pride sharpening both of their hands.`,
          actorA: a,
          actorB: b,
          bondArchetype: 'sworn_rivals',
          score,
          apply: () => {
            if (a.psych) a.psych.focus = Math.min(100, a.psych.focus + 14);
            if (b.psych) b.psych.focus = Math.min(100, b.psych.focus + 14);
            const abEdge = getRelation(state, a.id, b.id);
            abEdge.bondXp = Math.min(500, (abEdge.bondXp ?? 0) + 35);
            addPawnMemory(state, a, {
              kind: 'chat',
              otherId: b.id,
              otherName: b.name,
              moodDelta: 3,
              opinionDelta: -4,
              summary: `Refused to lose a prideful work wager against rival ${b.name}.`,
            });
            setSpeechBubble(a, '⚡', state.gameTime, 4.5, 'Watch this!');
            setSpeechBubble(b, '⚡', state.gameTime, 4.5, 'Try me.');
            return '+14 Focus each, Sworn Rivalry deepened';
          },
        });
      }

      // 3. Shieldmate Oath (Blood Siblings / rescued comrades)
      if (
        bond.archetype === 'blood_siblings' &&
        !wasFiredRecently('shieldmate_oath', a.id, b.id)
      ) {
        const score = 54 + bond.level * 10 + Math.max(0, (va.courage + vb.courage) * 0.12);
        candidates.push({
          templateId: 'shieldmate_oath',
          title: `Shieldmate Oath: ${a.name} & ${b.name}`,
          vignette: `${a.name} and ${b.name} checked each other's gear straps and swore neither would leave the other behind in a raid.`,
          actorA: a,
          actorB: b,
          bondArchetype: 'blood_siblings',
          score,
          apply: () => {
            adjustRelation(state, a.id, b.id, 7, true);
            const edge = getRelation(state, a.id, b.id);
            edge.bondXp = Math.min(500, (edge.bondXp ?? 0) + 40);
            addPawnMemory(state, a, {
              kind: 'fought_together',
              otherId: b.id,
              otherName: b.name,
              moodDelta: 6,
              opinionDelta: 0,
              summary: `Swore a shieldmate oath with ${b.name}.`,
            });
            setSpeechBubble(a, '🛡️', state.gameTime, 4.5, 'Got your back.');
            return '+7 Opinion, Blood Siblings bond XP +40';
          },
        });
      }

      // 4. Mentor Midnight Lesson (Mentor/Protege)
      if (
        bond.archetype === 'mentor_protege' &&
        !wasFiredRecently('mentor_midnight_lesson', a.id, b.id)
      ) {
        const score = 50 + bond.level * 9 + Math.max(0, (va.curiosity + vb.curiosity) * 0.15);
        candidates.push({
          templateId: 'mentor_midnight_lesson',
          title: `Lantern Lesson: ${a.name} & ${b.name}`,
          vignette: `${a.name} and ${b.name} traded hard-won frontier craft notes by lantern light long after supper.`,
          actorA: a,
          actorB: b,
          bondArchetype: 'mentor_protege',
          score,
          apply: () => {
            adjustRelation(state, a.id, b.id, 6, true);
            if (b.psych) b.psych.focus = Math.min(100, b.psych.focus + 12);
            addPawnMemory(state, b, {
              kind: 'mentored',
              otherId: a.id,
              otherName: a.name,
              moodDelta: 6,
              opinionDelta: 0,
              summary: `Learned frontier craft subtleties from ${a.name} by lantern light.`,
            });
            setSpeechBubble(a, '📖', state.gameTime, 4.5, 'Steady hands.');
            return '+6 Opinion, +12 Protege Focus';
          },
        });
      }

      // 5. Burden Shared (One stressed >= 90, other Compassionate & non-rival)
      const [stressed, helper] =
        (a.psych?.stress ?? 0) >= (b.psych?.stress ?? 0) ? [a, b] : [b, a];
      const helperVec = getPersonalityVectors(helper);
      if (
        (stressed.psych?.stress ?? 0) >= 90 &&
        helperVec.compassion >= 15 &&
        bond.archetype !== 'sworn_rivals' &&
        !wasFiredRecently('burden_shared', stressed.id, helper.id)
      ) {
        const score = 50 + Math.min(35, (stressed.psych!.stress - 80) * 0.25) + helperVec.compassion * 0.2;
        candidates.push({
          templateId: 'burden_shared',
          title: `Burden Shared: ${helper.name} Calms ${stressed.name}`,
          vignette: `Noticing ${stressed.name} fraying at the edges, ${helper.name} sat beside them with warm tea and listened without judgment.`,
          actorA: helper,
          actorB: stressed,
          bondArchetype: bond.archetype,
          score,
          apply: () => {
            if (stressed.psych) {
              stressed.psych.stress = Math.max(0, stressed.psych.stress - 32);
              stressed.psych.stressLevel =
                stressed.psych.stress >= 400
                  ? 4
                  : stressed.psych.stress >= 300
                    ? 3
                    : stressed.psych.stress >= 200
                      ? 2
                      : stressed.psych.stress >= 100
                        ? 1
                        : 0;
            }
            adjustRelation(state, stressed.id, helper.id, 10, true);
            addPawnMemory(state, stressed, {
              kind: 'chat',
              otherId: helper.id,
              otherName: helper.name,
              moodDelta: 8,
              opinionDelta: 0,
              summary: `${helper.name} talked me down from the brink over warm tea.`,
            });
            setSpeechBubble(helper, '💛', state.gameTime, 4.5, 'Breathe.');
            return '-32 Stress for burdened colonist, +10 Opinion';
          },
        });
      }

      // 6. Whispered Leverage (Strictly eyewitness-held unrevealed secret between witness & subject)
      const witnessedSec = legacySecrets.find(
        (sec) =>
          !sec.revealedPublicly &&
          ((sec.subjectId === b.id && sec.holderIds.includes(a.id)) ||
            (sec.subjectId === a.id && sec.holderIds.includes(b.id)))
      );
      if (witnessedSec && !wasFiredRecently('whispered_leverage', a.id, b.id)) {
        const holder = witnessedSec.subjectId === b.id ? a : b;
        const subject = witnessedSec.subjectId === b.id ? b : a;
        const score = 53 + Math.min(20, Math.round(witnessedSec.severity * 0.25));
        candidates.push({
          templateId: 'whispered_leverage',
          title: `Whispered Leverage: ${holder.name} & ${subject.name}`,
          vignette: `${holder.name} exchanged a knowing glance with ${subject.name} across the hearth — both aware that ${witnessedSec.kind.replace(/_/g, ' ')} has not been forgotten.`,
          actorA: holder,
          actorB: subject,
          bondArchetype: bond.archetype,
          score,
          apply: () => {
            adjustRelation(state, subject.id, holder.id, -4, false);
            if (holder.psych) holder.psych.focus = Math.min(100, holder.psych.focus + 6);
            addPawnMemory(state, subject, {
              kind: 'chat',
              otherId: holder.id,
              otherName: holder.name,
              moodDelta: -3,
              opinionDelta: 0,
              summary: `Felt the quiet weight of ${holder.name} knowing my secret (${witnessedSec.kind.replace(/_/g, ' ')}).`,
            });
            setSpeechBubble(holder, '🤫', state.gameTime, 4.2, 'Between us.');
            return `Witness leverage felt (-4 Subject Opinion, +6 Witness Focus)`;
          },
        });
      }

      // 7. Hearth Camaraderie (Friends bond spark during ordinary Days 3-14 camp life)
      if (
        bond.archetype === 'friends' &&
        bond.level >= 1 &&
        bond.opinion >= 28 &&
        !wasFiredRecently('hearth_camaraderie', a.id, b.id)
      ) {
        const score = 48 + bond.level * 8 + Math.max(0, (va.sociability + vb.sociability) * 0.1);
        candidates.push({
          templateId: 'hearth_camaraderie',
          title: `Hearthside Toast: ${a.name} & ${b.name}`,
          vignette: `${a.name} and ${b.name} lingered after shift over warm mugs, trading stories from before the crash and laughing away the frontier chill.`,
          actorA: a,
          actorB: b,
          bondArchetype: 'friends',
          score,
          apply: () => {
            adjustRelation(state, a.id, b.id, 6, true);
            if (a.psych) a.psych.stress = Math.max(0, a.psych.stress - 10);
            if (b.psych) b.psych.stress = Math.max(0, b.psych.stress - 10);
            addPawnMemory(state, a, {
              kind: 'feast',
              otherId: b.id,
              otherName: b.name,
              moodDelta: 6,
              opinionDelta: 0,
              summary: `Raised a quiet hearthside toast with ${b.name} during ${state.season}.`,
            });
            setSpeechBubble(a, '☕', state.gameTime, 4.5, 'To us.');
            setSpeechBubble(b, '😄', state.gameTime, 4.5);
            return '+6 Mutual Opinion, -10 Stress each';
          },
        });
      }
    }
  }

  candidates.sort((x, y) => y.score - x.score || x.templateId.localeCompare(y.templateId));
  const best = candidates[0];
  if (!best || best.score < minScore) {
    return {
      fired: false,
      reason: 'no_qualifying_storylet',
      seasonKey,
      seasonCount,
      maxPerSeason,
    };
  }

  const effectSummary = best.apply();
  stories.serial += 1;
  const record: StoryletRecord = {
    id: `storylet_${stories.serial}`,
    templateId: best.templateId,
    seasonKey,
    day: state.day,
    title: best.title,
    vignette: best.vignette,
    actorIds: [best.actorA.id, best.actorB.id],
    bondArchetype: best.bondArchetype,
    score: Math.round(best.score),
    effectSummary,
  };

  stories.firedStorylets.push(record);
  if (stories.firedStorylets.length > 6) {
    stories.firedStorylets.splice(0, stories.firedStorylets.length - 6);
  }
  stories.storyletCountBySeason[seasonKey] = seasonCount + 1;
  const seasonKeys = Object.keys(stories.storyletCountBySeason);
  if (seasonKeys.length > 6) {
    for (const oldKey of seasonKeys.slice(0, seasonKeys.length - 6)) {
      delete stories.storyletCountBySeason[oldKey];
    }
  }

  emitLiving(state, {
    kind: 'effect',
    action: 'storylet',
    actor: best.actorA.id,
    other: best.actorB.id,
    plan: record.id,
    text: `${best.vignette} (${effectSummary})`,
    x: best.actorA.x,
    y: best.actorA.y,
  });
  announce(state, {
    actor: best.actorA,
    other: best.actorB,
    category: 'house',
    title: best.title,
    text: best.vignette,
    plan: record.id,
  });

  return {
    fired: true,
    reason: 'storylet_fired',
    seasonKey,
    seasonCount: seasonCount + 1,
    maxPerSeason,
    storylet: record,
  };
}

registerLivingStoriesBridge({
  stepDeferredIntents,
  stepStoryletDirector,
});

