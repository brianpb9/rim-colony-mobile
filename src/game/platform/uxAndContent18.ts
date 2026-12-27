import { hostile } from '../ai/attack';
import { handsFreeActive } from '../ai/living';
import { hasArrived, isAtCamp } from '../character/journey';
import { isResting } from '../character/rest';
import { clothStock, patterns, warmth, sunProtection, type Pattern } from '../character/wardrobe';
import { getColonyIndex } from '../colonyIndex';
import { STRUCTURES, WEAPONS } from '../constants';
import { dishes, ingredients, mealTarget, pantry, recipes, type Dish } from '../recipes';
import {
  encodeChallengeCode,
  encodeStateChallengeCode,
  type ChallengeConfig,
  type ChallengePreset,
} from '../challengeCode';
import { generateStartingCrew } from '../mapGen';
import type {
  BiomeType,
  DifficultyType,
  EventHistoryEntry,
  GameState,
  Pawn,
  ResourceType,
  RoleType,
  ScenarioType,
  StructureType,
  WeaponType,
} from '../types';

/**
 * RimFront 1.8.0 UX & Content Platform Systems
 *
 * Implements:
 * - RF-045: Unified story stage + choice + outcome resolver (deduplicated dispatch & cargo grants)
 * - RF-140: On-map scene readability director (single readable cue, zero competing callouts, topic variety)
 * - RF-204: Single-event map priority + idle-reason & transit/rest classifier
 * - RF-216: Mood-drop root-cause explainer with source event & actionable recovery step
 * - RF-245 & RF-318: Versioned content-pack & schema registry (deterministic load order, conflict validation, forward/backward migration)
 * - RF-273: Mine-shoring & underground protection selector (real costs, mining yield/safety, non-stacking off-role rules)
 * - RF-275: Scalable population group summaries (`buildPopulationGroupSummary`) at 3/8/20+ population
 * - RF-296: Craft/build requirement explainer (missing materials, substitutes, duration, output, automation preservation)
 * - RF-314: Real-event chronicle compiler, JSON/Markdown exporter & clean-camera capture mode (`hideHudForCapture`)
 * - RF-316: Progressive-disclosure HUD model (primary survival needs first, tap-to-expand, cause & action per metric)
 */

// ============================================================================
// RF-045: Unified Story Stage + Choice + Outcome Resolver
// ============================================================================

export interface StoryCargoGrant {
  resource: ResourceType;
  amount: number;
  grantKey?: string;
}

export interface AppliedStoryCargo {
  grantKey: string;
  resource: ResourceType;
  amount: number;
  day: number;
}

export interface StoryDispatchInput {
  storyId: string;
  stageId: string;
  choiceId?: string;
  choiceLabel?: string;
  outcomeId?: string;
  outcomeSummary?: string;
  title: string;
  detail: string;
  severity?: 'info' | 'good' | 'warn' | 'danger';
  day?: number;
  hour?: number;
  actorIds?: string[];
  cargoGrants?: StoryCargoGrant[];
  sourceEventId?: string;
  focusX?: number;
  focusY?: number;
  completed?: boolean;
}

export interface UnifiedStoryEntry {
  storyId: string;
  title: string;
  stages: string[];
  latestStageId: string;
  choiceId?: string;
  choiceLabel?: string;
  outcomeId?: string;
  outcomeSummary?: string;
  detail: string;
  severity: 'info' | 'good' | 'warn' | 'danger';
  day: number;
  hour: number;
  actorIds: string[];
  dispatchKeys: string[];
  cargoGranted: AppliedStoryCargo[];
  sourceEventId?: string;
  focusX?: number;
  focusY?: number;
  completed: boolean;
}

export interface StoryDispatchResult {
  ok: boolean;
  duplicate: boolean;
  dispatchKey: string;
  entry: UnifiedStoryEntry;
  appliedCargo: AppliedStoryCargo[];
  skippedCargoKeys: string[];
  reason?: string;
}

// ============================================================================
// RF-140: On-Map Scene Readability Director
// ============================================================================

export type SceneCueCategory =
  | 'hazard'
  | 'medical'
  | 'combat'
  | 'story'
  | 'craft'
  | 'social'
  | 'shelter'
  | 'supply'
  | 'calm_life';

export interface SceneCueCandidate {
  id: string;
  topicKey: string;
  category: SceneCueCategory;
  headline: string;
  subline: string;
  actionHint: string;
  priority: number;
  focusX?: number;
  focusY?: number;
  actorId?: string;
  actorName?: string;
  readableWithoutProfile: boolean;
}

export interface SceneHistoryEntry {
  id: string;
  topicKey: string;
  category: SceneCueCategory;
  shownAt: number;
}

export interface SceneReadabilityDecision {
  primaryCue: SceneCueCandidate | null;
  suppressedCount: number;
  suppressedIds: string[];
  repeatedTopicBlocked: boolean;
  competingCalloutCount: 0 | 1;
  calmVarietyUsed: boolean;
}

// ============================================================================
// RF-204: Single-Event Map Priority + Idle-Reason Classifier
// ============================================================================

export interface PrioritizedMapEvent {
  id: string;
  category: 'combat' | 'fire' | 'medical' | 'story' | 'supply' | 'project' | 'calm';
  severity: 'info' | 'good' | 'warn' | 'danger';
  priority: number;
  title: string;
  summary: string;
  nextAction: string;
  focusX?: number;
  focusY?: number;
  actorId?: string;
  queuedSecondaryCount: number;
}

export type ColonistActivityCategory =
  | 'sleeping_in_bed'
  | 'sleeping_on_ground'
  | 'walking_to_bed'
  | 'transit_to_work'
  | 'actively_working'
  | 'genuinely_idle'
  | 'downed'
  | 'drafted'
  | 'mental_break'
  | 'away'
  | 'dead';

export type IdleReasonCode =
  | 'none'
  | 'recovery_breather'
  | 'awaiting_burial_policy'
  | 'low_wood_manual_override'
  | 'low_wood_review_plan'
  | 'blocked_project'
  | 'no_research_topic'
  | 'no_open_designations'
  | 'awaiting_shift_window';

export interface ColonistActivityClassification {
  pawnId: string;
  pawnName: string;
  category: ColonistActivityCategory;
  isTransit: boolean;
  isActuallySleeping: boolean;
  isGenuinelyIdle: boolean;
  label: string;
  idleReasonCode: IdleReasonCode;
  idleReason: string;
  waitSecondsRemaining: number;
  nextAction: string;
  focusX: number;
  focusY: number;
}

export interface MapPriorityAndIdleReport {
  primaryEvent: PrioritizedMapEvent | null;
  colonists: ColonistActivityClassification[];
  counts: {
    inTransitCount: number;
    workingCount: number;
    walkingToBedCount: number;
    sleepingCount: number;
    genuinelyIdleCount: number;
  };
}

// ============================================================================
// RF-216: Mood-Drop Root-Cause Explainer
// ============================================================================

export type MoodCauseCategory =
  | 'thought'
  | 'memory'
  | 'need_food'
  | 'need_rest'
  | 'need_joy'
  | 'need_social'
  | 'need_comfort'
  | 'weather'
  | 'injury_illness'
  | 'relationship'
  | 'environment';

export interface MoodDropCause {
  id: string;
  category: MoodCauseCategory;
  label: string;
  delta: number;
  sourceEventId?: string;
  sourceSummary: string;
  recoveryAction: string;
  actionTarget?: {
    kind: 'build' | 'cook' | 'rest' | 'tend' | 'social' | 'weather_gear' | 'clean' | 'inspect';
    structure?: StructureType;
    focusX?: number;
    focusY?: number;
  };
}

export interface MoodExplanationReport {
  pawnId: string;
  pawnName: string;
  currentMood: number;
  targetMood: number;
  moodTrend: number;
  totalNegativeDelta: number;
  causes: MoodDropCause[];
  primaryCause: MoodDropCause | null;
  allCausesMapped: boolean;
}

// ============================================================================
// RF-245 & RF-318: Versioned Content-Pack & Schema Registry
// ============================================================================

export const CURRENT_CONTENT_SCHEMA_VERSION = 2;

export type ContentDomain = 'materials' | 'recipes' | 'structures' | 'stories';

export interface ContentMaterialDef {
  id: string;
  name: string;
  stackLimit: number;
  baseValue: number;
  tags: string[];
  schemaVersion: number;
  packId: string;
  _forwardExtensions?: Record<string, unknown>;
}

export interface ContentRecipeDef {
  id: string;
  name: string;
  inputs: Record<string, number>;
  outputId: string;
  outputAmount: number;
  workSeconds: number;
  substitutes?: Record<string, string[]>;
  schemaVersion: number;
  packId: string;
  _forwardExtensions?: Record<string, unknown>;
}

export interface ContentStructureDef {
  id: string;
  name: string;
  category: string;
  cost: Record<string, number>;
  maxHp: number;
  work: number;
  schemaVersion: number;
  packId: string;
  _forwardExtensions?: Record<string, unknown>;
}

export interface ContentStoryDef {
  id: string;
  title: string;
  minDay: number;
  stages: string[];
  cargoRewards?: Array<{ resource: ResourceType; amount: number }>;
  schemaVersion: number;
  packId: string;
  _forwardExtensions?: Record<string, unknown>;
}

export interface ContentPackInput {
  packId: string;
  version: string;
  schemaVersion: number;
  loadOrder?: number;
  dependsOn?: string[];
  overrides?: boolean;
  materials?: Array<Record<string, unknown>>;
  recipes?: Array<Record<string, unknown>>;
  structures?: Array<Record<string, unknown>>;
  stories?: Array<Record<string, unknown>>;
}

export interface PackValidationIssue {
  severity: 'error' | 'warn';
  packId: string;
  domain?: ContentDomain;
  itemId?: string;
  code:
    | 'INVALID_PACK'
    | 'INVALID_SCHEMA'
    | 'MISSING_DEPENDENCY'
    | 'CIRCULAR_DEPENDENCY'
    | 'ID_CONFLICT'
    | 'OVERRIDE_APPLIED'
    | 'MIGRATED_FROM_V1'
    | 'FORWARD_SCHEMA_COMPAT';
  message: string;
}

export interface ContentRegistrySnapshot {
  coreSchemaVersion: number;
  loadOrder: string[];
  activePackIds: string[];
  disabledPackIds: string[];
  materials: Record<string, ContentMaterialDef>;
  recipes: Record<string, ContentRecipeDef>;
  structures: Record<string, ContentStructureDef>;
  stories: Record<string, ContentStoryDef>;
  issues: PackValidationIssue[];
  migratedCount: number;
  forwardCompatCount: number;
}

// ============================================================================
// RF-273: Mine-Shoring / Underground Protection Selector
// ============================================================================

export type MineProtectionProfileId =
  | 'none'
  | 'timber_shoring'
  | 'reinforced_arch'
  | 'miners_armor'
  | 'deep_bolting';

export type MineDepthBand = 'surface' | 'shallow' | 'deep' | 'abyssal';

export interface MineProtectionProfile {
  id: MineProtectionProfileId;
  name: string;
  description: string;
  cost: Partial<Record<ResourceType, number>>;
  clothCost: number;
  miningSpeedMult: number;
  miningYieldMult: number;
  caveInRiskReduction: number; // 0..1
  miningDamageReduction: number; // 0..1 while mining
  offRoleDamageReduction: number; // 0..1 outside mining
  stacksWithBodyArmor: false;
  recommendedBiomes: BiomeType[];
  minDepth: MineDepthBand;
}

export interface ActiveMineProtectionRecord {
  pawnId: string;
  profileId: MineProtectionProfileId;
  depth: MineDepthBand;
  equippedDay: number;
  paidCost: Partial<Record<ResourceType, number>>;
  paidCloth: number;
}

export interface MineProtectionEvaluation {
  pawnId: string;
  profileId: MineProtectionProfileId;
  biome: BiomeType;
  depth: MineDepthBand;
  isMining: boolean;
  miningSpeedMult: number;
  miningYieldMult: number;
  baseCaveInRisk: number;
  effectiveCaveInRisk: number;
  effectiveDamageReduction: number;
  bodyArmorActive: boolean;
  stackedWithBodyArmor: false;
  biomeNote: string;
}

// ============================================================================
// RF-275: Scalable Population Group Summaries
// ============================================================================

export type PopulationScaleTier = 'small_camp' | 'growing_settlement' | 'large_colony';

export interface StrugglingSettlerSummary {
  pawnId: string;
  name: string;
  primaryRole: RoleType;
  districtId: string;
  mood: number;
  food: number;
  rest: number;
  hpPct: number;
  issues: string[];
  urgencyScore: number;
  focusX: number;
  focusY: number;
}

export interface PopulationGroup {
  groupId: string;
  label: string;
  kind: 'role' | 'struggling';
  memberIds: string[];
  memberNames: string[];
  count: number;
  avgMood: number;
  avgFood: number;
  avgRest: number;
  strugglingIds: string[];
  bottleneck: string | null;
  drillDownAction: string;
}

export interface DistrictServiceComparison {
  districtId: string;
  label: string;
  population: number;
  avgMood: number;
  bedsInDistrict: number;
  foodStationsInDistrict: number;
  medicalBedsInDistrict: number;
  heatOrCoolInDistrict: number;
  missingServices: string[];
}

export interface ServiceCoverageGap {
  service: 'beds' | 'meals' | 'medical' | 'recreation' | 'thermal' | 'defense';
  needed: number;
  available: number;
  deficit: number;
  affectedGroupIds: string[];
  severity: 'ok' | 'warn' | 'critical';
  recommendation: string;
}

export interface PopulationGroupSummary {
  scaleTier: PopulationScaleTier;
  totalPopulation: number;
  atCampCount: number;
  awayCount: number;
  groups: PopulationGroup[];
  districts: DistrictServiceComparison[];
  strugglingSettlers: StrugglingSettlerSummary[];
  bottlenecks: string[];
  serviceGaps: ServiceCoverageGap[];
}

export interface PopulationDrillDownResult {
  group: PopulationGroup | null;
  members: Array<{
    pawnId: string;
    name: string;
    primaryRole: RoleType;
    mood: number;
    food: number;
    rest: number;
    hpPct: number;
    issues: string[];
    focusX: number;
    focusY: number;
  }>;
  relatedServiceGaps: ServiceCoverageGap[];
}

// ============================================================================
// RF-296: Craft/Build Requirement Explainer
// ============================================================================

export type OrderKind = 'build' | 'cook' | 'craft_weapon' | 'tailor';

export interface MaterialSubstituteOption {
  resource: string;
  ratio: number;
  available: number;
  neededIfUsed: number;
  canCoverMissing: boolean;
  note: string;
}

export interface MaterialRequirementDetail {
  resource: string;
  required: number;
  available: number;
  missing: number;
  satisfied: boolean;
  sourceHint: string;
  substitutes: MaterialSubstituteOption[];
}

export interface OrderAutomationSnapshot {
  kitchenAuto: boolean;
  kitchenPaused: boolean;
  handsFree: boolean;
  autopilotEnabled: boolean;
  autoRebuild: boolean;
  gearLockedCount: number;
}

export interface OrderRequirementExplanation {
  orderKind: OrderKind;
  targetId: string;
  label: string;
  valid: boolean;
  canExecuteNow: boolean;
  canExecuteWithSubstitutes: boolean;
  requirements: MaterialRequirementDetail[];
  missingSummary: string;
  estimatedDurationSeconds: number;
  expectedOutput: string;
  automationPreserved: true;
  automationState: OrderAutomationSnapshot;
}

// ============================================================================
// RF-314: Real-Event Chronicle Compiler & Clean-Camera Capture Mode
// ============================================================================

export interface CaptureSnapshot {
  id: string;
  label: string;
  day: number;
  hour: number;
  structuresBuilt: number;
  population: number;
  avgMood: number;
  topEmotionSummary: string;
  cameraX: number;
  cameraY: number;
  cameraZoom: number;
}

export interface CleanCameraCaptureState {
  hideHudForCapture: boolean;
  captureMode: 'off' | 'photo' | 'before_after';
  showEmotionTags: boolean;
  snapshots: CaptureSnapshot[];
  lastToggledAt: number;
}

export interface CompiledChronicleEntry {
  id: string;
  day: number;
  hour: number;
  title: string;
  detail: string;
  severity: 'info' | 'good' | 'warn' | 'danger';
  actorIds: string[];
  actorNames: string[];
  source: 'eventHistory' | 'story' | 'memory' | 'memorial';
  verifiedReal: true;
}

export interface CompiledChronicle {
  schemaVersion: 1;
  colonyName: string;
  biome: BiomeType;
  day: number;
  population: number;
  entries: CompiledChronicleEntry[];
  beforeAfterSnapshots: CaptureSnapshot[];
  generatedAtGameTime: number;
}

// ============================================================================
// RF-316: Progressive-Disclosure HUD Model
// ============================================================================

export type HudMetricId =
  | 'food'
  | 'health'
  | 'shelter'
  | 'mood'
  | 'wood'
  | 'power'
  | 'defense'
  | 'population';

export interface HudDisclosureMetric {
  id: HudMetricId;
  tier: 'primary' | 'secondary';
  label: string;
  valueText: string;
  numericValue: number;
  status: 'good' | 'warn' | 'critical';
  cause: string;
  actionLabel: string;
  actionKind: string;
  expanded: boolean;
  detailLines: string[];
  ariaSummary: string;
}

export interface ProgressiveHudModel {
  primaryMetrics: HudDisclosureMetric[];
  secondaryMetrics: HudDisclosureMetric[];
  expandedMetricIds: HudMetricId[];
  mapAccessibilitySummary: string;
}

// ============================================================================
// Root Persistent Module State
// ============================================================================

export interface UxAndContent18State {
  version: 1;
  stories: Record<string, UnifiedStoryEntry>;
  cargoGrantRegistry: Record<string, AppliedStoryCargo>;
  sceneDirector: {
    history: SceneHistoryEntry[];
    lastCueId: string | null;
    lastTopicKey: string | null;
    consecutiveSameTopic: number;
  };
  contentRegistry: {
    activeSnapshot: ContentRegistrySnapshot | null;
    lastHealthySnapshot: ContentRegistrySnapshot | null;
  };
  mineProtection: Record<string, ActiveMineProtectionRecord>;
  capture: CleanCameraCaptureState;
  hudDisclosure: {
    expandedMetricIds: HudMetricId[];
  };
}

type GameStateWithUxContent18 = GameState & {
  uxContent18?: UxAndContent18State;
};

function createFreshUxAndContent18State(): UxAndContent18State {
  return {
    version: 1,
    stories: {},
    cargoGrantRegistry: {},
    sceneDirector: {
      history: [],
      lastCueId: null,
      lastTopicKey: null,
      consecutiveSameTopic: 0,
    },
    contentRegistry: {
      activeSnapshot: null,
      lastHealthySnapshot: null,
    },
    mineProtection: {},
    capture: {
      hideHudForCapture: false,
      captureMode: 'off',
      showEmotionTags: true,
      snapshots: [],
      lastToggledAt: 0,
    },
    hudDisclosure: {
      expandedMetricIds: [],
    },
  };
}

export function ensureUxAndContent18(state: GameState): UxAndContent18State {
  const s = state as GameStateWithUxContent18;
  if (s.uxContent18 && s.uxContent18.version === 1) {
    const mod = s.uxContent18;
    if (!mod.stories || typeof mod.stories !== 'object') mod.stories = {};
    if (!mod.cargoGrantRegistry || typeof mod.cargoGrantRegistry !== 'object') mod.cargoGrantRegistry = {};
    if (!mod.sceneDirector || typeof mod.sceneDirector !== 'object') {
      mod.sceneDirector = createFreshUxAndContent18State().sceneDirector;
    }
    if (!Array.isArray(mod.sceneDirector.history)) mod.sceneDirector.history = [];
    if (!mod.contentRegistry || typeof mod.contentRegistry !== 'object') {
      mod.contentRegistry = createFreshUxAndContent18State().contentRegistry;
    }
    if (!mod.mineProtection || typeof mod.mineProtection !== 'object') mod.mineProtection = {};
    if (!mod.capture || typeof mod.capture !== 'object') {
      mod.capture = createFreshUxAndContent18State().capture;
    }
    if (!Array.isArray(mod.capture.snapshots)) mod.capture.snapshots = [];
    if (!mod.hudDisclosure || typeof mod.hudDisclosure !== 'object') {
      mod.hudDisclosure = { expandedMetricIds: [] };
    }
    if (!Array.isArray(mod.hudDisclosure.expandedMetricIds)) {
      mod.hudDisclosure.expandedMetricIds = [];
    }
    return mod;
  }
  const fresh = createFreshUxAndContent18State();
  s.uxContent18 = fresh;
  return fresh;
}

export function serializeUxAndContent18State(state: GameState): string {
  return JSON.stringify(ensureUxAndContent18(state));
}

export function deserializeUxAndContent18State(raw: string): UxAndContent18State | null {
  if (typeof raw !== 'string' || raw.trim().length === 0) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<UxAndContent18State>;
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) return null;
    const base = createFreshUxAndContent18State();
    return {
      version: 1,
      stories: parsed.stories && typeof parsed.stories === 'object' ? parsed.stories : base.stories,
      cargoGrantRegistry:
        parsed.cargoGrantRegistry && typeof parsed.cargoGrantRegistry === 'object'
          ? parsed.cargoGrantRegistry
          : base.cargoGrantRegistry,
      sceneDirector:
        parsed.sceneDirector && typeof parsed.sceneDirector === 'object'
          ? {
              history: Array.isArray(parsed.sceneDirector.history) ? parsed.sceneDirector.history : [],
              lastCueId: typeof parsed.sceneDirector.lastCueId === 'string' ? parsed.sceneDirector.lastCueId : null,
              lastTopicKey:
                typeof parsed.sceneDirector.lastTopicKey === 'string' ? parsed.sceneDirector.lastTopicKey : null,
              consecutiveSameTopic:
                typeof parsed.sceneDirector.consecutiveSameTopic === 'number' &&
                Number.isFinite(parsed.sceneDirector.consecutiveSameTopic)
                  ? parsed.sceneDirector.consecutiveSameTopic
                  : 0,
            }
          : base.sceneDirector,
      contentRegistry:
        parsed.contentRegistry && typeof parsed.contentRegistry === 'object'
          ? {
              activeSnapshot: parsed.contentRegistry.activeSnapshot ?? null,
              lastHealthySnapshot: parsed.contentRegistry.lastHealthySnapshot ?? null,
            }
          : base.contentRegistry,
      mineProtection:
        parsed.mineProtection && typeof parsed.mineProtection === 'object'
          ? parsed.mineProtection
          : base.mineProtection,
      capture:
        parsed.capture && typeof parsed.capture === 'object'
          ? {
              hideHudForCapture: Boolean(parsed.capture.hideHudForCapture),
              captureMode:
                parsed.capture.captureMode === 'photo' || parsed.capture.captureMode === 'before_after'
                  ? parsed.capture.captureMode
                  : 'off',
              showEmotionTags: parsed.capture.showEmotionTags !== false,
              snapshots: Array.isArray(parsed.capture.snapshots) ? parsed.capture.snapshots : [],
              lastToggledAt:
                typeof parsed.capture.lastToggledAt === 'number' && Number.isFinite(parsed.capture.lastToggledAt)
                  ? parsed.capture.lastToggledAt
                  : 0,
            }
          : base.capture,
      hudDisclosure:
        parsed.hudDisclosure && typeof parsed.hudDisclosure === 'object'
          ? {
              expandedMetricIds: Array.isArray(parsed.hudDisclosure.expandedMetricIds)
                ? parsed.hudDisclosure.expandedMetricIds
                : [],
            }
          : base.hudDisclosure,
    };
  } catch {
    return null;
  }
}

export function restoreUxAndContent18State(state: GameState, raw: string | UxAndContent18State): boolean {
  const restored = typeof raw === 'string' ? deserializeUxAndContent18State(raw) : raw;
  if (!restored || restored.version !== 1) return false;
  (state as GameStateWithUxContent18).uxContent18 = restored;
  ensureUxAndContent18(state);
  return true;
}

// ============================================================================
// Shared Helpers
// ============================================================================

const VALID_RESOURCES: ReadonlySet<ResourceType> = new Set<ResourceType>([
  'wood',
  'steel',
  'stone',
  'raw_food',
  'meal',
  'medicine',
  'silver',
]);

function isResourceType(value: string): value is ResourceType {
  return VALID_RESOURCES.has(value as ResourceType);
}

function activeColonyPawns(state: GameState): Pawn[] {
  return state.pawns.filter((p) => p.faction === 'colony' && !p.dead);
}

function presentColonyPawns(state: GameState): Pawn[] {
  return activeColonyPawns(state).filter(
    (p) =>
      isAtCamp(p) &&
      hasArrived(state, p) &&
      !state.activeExpeditions?.some((e) => e.pawnIds.includes(p.id))
  );
}

function outsideWorkReach(pawn: Pawn): boolean {
  const { targetX: x, targetY: y } = pawn.job;
  if (x == null || y == null) return pawn.path.length > 0;
  return Math.hypot(x + 0.5 - pawn.x, y + 0.5 - pawn.y) > 1.55;
}

function primaryRoleOf(pawn: Pawn): RoleType {
  const roles: RoleType[] = ['doctor', 'cook', 'builder', 'miner', 'grower', 'researcher', 'hauler'];
  if (pawn.priorities) {
    let best: RoleType = 'hauler';
    let bestPrio = 99;
    for (const r of roles) {
      const p = pawn.priorities[r];
      if (p > 0 && p < bestPrio) {
        bestPrio = p;
        best = r;
      }
    }
    if (bestPrio < 99) return best;
  }
  for (const r of roles) {
    if (pawn.roles?.[r]) return r;
  }
  return 'hauler';
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

// ============================================================================
// RF-045 Implementation: Unified Story Stage + Choice + Outcome Resolver
// ============================================================================

export function resolveUnifiedStoryStep(state: GameState, input: StoryDispatchInput): StoryDispatchResult {
  const mod = ensureUxAndContent18(state);
  const storyId = input.storyId.trim();
  const stageId = input.stageId.trim();
  const dispatchKey = `${storyId}:${stageId}:${input.choiceId ?? '_'}:${input.outcomeId ?? '_'}`;

  if (!storyId || !stageId) {
    const fallback: UnifiedStoryEntry = {
      storyId: storyId || 'invalid',
      title: input.title || 'Invalid Story',
      stages: stageId ? [stageId] : [],
      latestStageId: stageId || 'invalid',
      detail: input.detail || '',
      severity: input.severity ?? 'info',
      day: input.day ?? state.day,
      hour: input.hour ?? state.hour,
      actorIds: input.actorIds ?? [],
      dispatchKeys: [],
      cargoGranted: [],
      completed: false,
    };
    return {
      ok: false,
      duplicate: false,
      dispatchKey,
      entry: fallback,
      appliedCargo: [],
      skippedCargoKeys: [],
      reason: 'storyId and stageId are required.',
    };
  }

  const existing = mod.stories[storyId];
  if (existing && existing.dispatchKeys.includes(dispatchKey)) {
    const skippedCargoKeys = (input.cargoGrants ?? []).map(
      (g, idx) => g.grantKey ?? `${storyId}:${g.resource}:${g.amount}:${idx}`
    );
    return {
      ok: false,
      duplicate: true,
      dispatchKey,
      entry: existing,
      appliedCargo: [],
      skippedCargoKeys,
      reason: `Story step "${dispatchKey}" was already dispatched.`,
    };
  }

  const day = typeof input.day === 'number' && Number.isFinite(input.day) ? input.day : state.day;
  const hour = typeof input.hour === 'number' && Number.isFinite(input.hour) ? input.hour : state.hour;
  const actorIds = Array.from(new Set([...(existing?.actorIds ?? []), ...(input.actorIds ?? [])]));

  const appliedCargo: AppliedStoryCargo[] = [];
  const skippedCargoKeys: string[] = [];

  for (let i = 0; i < (input.cargoGrants ?? []).length; i++) {
    const grant = input.cargoGrants![i];
    if (!grant || !isResourceType(grant.resource)) continue;
    const amount = Math.floor(grant.amount);
    if (!Number.isSafeInteger(amount) || amount <= 0) continue;
    const grantKey = grant.grantKey?.trim() || `${storyId}:${grant.resource}:${amount}`;
    if (mod.cargoGrantRegistry[grantKey]) {
      skippedCargoKeys.push(grantKey);
      continue;
    }
    state.resources[grant.resource] = (state.resources[grant.resource] ?? 0) + amount;
    const receipt: AppliedStoryCargo = {
      grantKey,
      resource: grant.resource,
      amount,
      day,
    };
    mod.cargoGrantRegistry[grantKey] = receipt;
    appliedCargo.push(receipt);
  }

  const stages = existing ? [...existing.stages] : [];
  if (!stages.includes(stageId)) stages.push(stageId);

  const mergedEntry: UnifiedStoryEntry = {
    storyId,
    title: input.title || existing?.title || storyId,
    stages,
    latestStageId: stageId,
    choiceId: input.choiceId ?? existing?.choiceId,
    choiceLabel: input.choiceLabel ?? existing?.choiceLabel,
    outcomeId: input.outcomeId ?? existing?.outcomeId,
    outcomeSummary: input.outcomeSummary ?? existing?.outcomeSummary,
    detail: input.detail || existing?.detail || '',
    severity: input.severity ?? existing?.severity ?? 'info',
    day,
    hour,
    actorIds,
    dispatchKeys: [...(existing?.dispatchKeys ?? []), dispatchKey],
    cargoGranted: [...(existing?.cargoGranted ?? []), ...appliedCargo],
    sourceEventId: input.sourceEventId ?? existing?.sourceEventId,
    focusX: input.focusX ?? existing?.focusX,
    focusY: input.focusY ?? existing?.focusY,
    completed: Boolean(input.completed || input.outcomeId || existing?.completed),
  };

  mod.stories[storyId] = mergedEntry;

  // Keep a single unified entry in state.eventHistory for this storyId (no fragmented duplicates)
  const historyId = `story-${storyId}`;
  const summaryParts = [mergedEntry.detail];
  if (mergedEntry.choiceLabel) summaryParts.push(`Choice: ${mergedEntry.choiceLabel}.`);
  if (mergedEntry.outcomeSummary) summaryParts.push(`Outcome: ${mergedEntry.outcomeSummary}.`);
  if (mergedEntry.cargoGranted.length > 0) {
    const cargoText = mergedEntry.cargoGranted.map((c) => `+${c.amount} ${c.resource}`).join(', ');
    summaryParts.push(`Cargo: ${cargoText}.`);
  }

  if (!Array.isArray(state.eventHistory)) state.eventHistory = [];
  const historyRecord: EventHistoryEntry = {
    id: historyId,
    day: mergedEntry.day,
    hour: mergedEntry.hour,
    severity: mergedEntry.severity,
    title: mergedEntry.title,
    detail: summaryParts.filter(Boolean).join(' '),
    actorIds: mergedEntry.actorIds,
    focusX: mergedEntry.focusX,
    focusY: mergedEntry.focusY,
  };
  const existingIdx = state.eventHistory.findIndex((e) => e.id === historyId);
  if (existingIdx >= 0) {
    state.eventHistory[existingIdx] = historyRecord;
  } else {
    state.eventHistory.push(historyRecord);
  }

  return {
    ok: true,
    duplicate: false,
    dispatchKey,
    entry: mergedEntry,
    appliedCargo,
    skippedCargoKeys,
  };
}

export function getUnifiedStoryTimeline(state: GameState): UnifiedStoryEntry[] {
  const mod = ensureUxAndContent18(state);
  return Object.values(mod.stories).sort((a, b) => a.day - b.day || a.hour - b.hour || a.storyId.localeCompare(b.storyId));
}

export function verifyNoDuplicateStoryCargo(state: GameState): {
  ok: boolean;
  duplicateCargoKeys: string[];
  duplicateDispatchKeys: string[];
} {
  const mod = ensureUxAndContent18(state);
  const seenCargo = new Set<string>();
  const duplicateCargoKeys: string[] = [];
  const seenDispatch = new Set<string>();
  const duplicateDispatchKeys: string[] = [];

  for (const story of Object.values(mod.stories)) {
    for (const key of story.dispatchKeys) {
      if (seenDispatch.has(key)) duplicateDispatchKeys.push(key);
      else seenDispatch.add(key);
    }
    for (const cargo of story.cargoGranted) {
      if (seenCargo.has(cargo.grantKey)) duplicateCargoKeys.push(cargo.grantKey);
      else seenCargo.add(cargo.grantKey);
    }
  }

  return {
    ok: duplicateCargoKeys.length === 0 && duplicateDispatchKeys.length === 0,
    duplicateCargoKeys,
    duplicateDispatchKeys,
  };
}

// ============================================================================
// RF-140 Implementation: On-Map Scene Readability Director
// ============================================================================

export function collectOnMapSceneCandidates(state: GameState): SceneCueCandidate[] {
  const candidates: SceneCueCandidate[] = [];
  const idx = getColonyIndex(state);
  const crew = presentColonyPawns(state);

  const fire = idx.fireTiles.find((t) => (t.fire ?? 0) > 0);
  if (fire) {
    candidates.push({
      id: `cue-fire-${fire.x}-${fire.y}`,
      topicKey: 'hazard:fire',
      category: 'hazard',
      headline: `Fire burning (${idx.fireTiles.length} tile${idx.fireTiles.length === 1 ? '' : 's'})`,
      subline: 'Flames threaten nearby structures and stockpiles.',
      actionHint: 'Focus fire and dispatch firefighters.',
      priority: 100,
      focusX: fire.x + 0.5,
      focusY: fire.y + 0.5,
      readableWithoutProfile: true,
    });
  }

  const threat = state.pawns.find(hostile);
  if (threat) {
    const count = state.pawns.filter(hostile).length;
    candidates.push({
      id: `cue-combat-${threat.id}`,
      topicKey: 'combat:hostiles',
      category: 'combat',
      headline: `${count} hostile${count === 1 ? '' : 's'} sighted`,
      subline: state.pendingRaidNegotiation
        ? 'Parley terms available before engagement.'
        : 'Hostiles approaching camp perimeter.',
      actionHint: 'Draft defenders behind cover.',
      priority: 98,
      focusX: threat.x,
      focusY: threat.y,
      actorId: threat.id,
      actorName: threat.name,
      readableWithoutProfile: true,
    });
  }

  const downedOrBleeding = crew
    .filter((p) => p.downed || p.bleeding > 0)
    .sort((a, b) => Number(b.downed) - Number(a.downed) || b.bleeding - a.bleeding)[0];
  if (downedOrBleeding) {
    candidates.push({
      id: `cue-medical-${downedOrBleeding.id}`,
      topicKey: `medical:${downedOrBleeding.id}`,
      category: 'medical',
      headline: `${downedOrBleeding.name} needs immediate aid`,
      subline: downedOrBleeding.downed
        ? `Downed at ${Math.ceil(downedOrBleeding.hp)}/${downedOrBleeding.maxHp} HP.`
        : `Bleeding (${downedOrBleeding.bleeding.toFixed(1)} HP/s).`,
      actionHint: 'Assign a doctor to rescue and tend.',
      priority: 96,
      focusX: downedOrBleeding.x,
      focusY: downedOrBleeding.y,
      actorId: downedOrBleeding.id,
      actorName: downedOrBleeding.name,
      readableWithoutProfile: true,
    });
  }

  if (state.pendingEvent) {
    candidates.push({
      id: `cue-story-${state.pendingEvent.id}`,
      topicKey: `story:${state.pendingEvent.id}`,
      category: 'story',
      headline: state.pendingEvent.title,
      subline: `${state.pendingEvent.candidate.name} awaits your decision at the camp edge.`,
      actionHint: 'Review arrival terms and decide.',
      priority: 82,
      focusX: state.pendingEvent.candidate.x,
      focusY: state.pendingEvent.candidate.y,
      actorId: state.pendingEvent.candidate.id,
      actorName: state.pendingEvent.candidate.name,
      readableWithoutProfile: true,
    });
  }

  const hungry = crew.find((p) => p.food <= 28);
  if (hungry) {
    candidates.push({
      id: `cue-supply-food-${hungry.id}`,
      topicKey: 'supply:food',
      category: 'supply',
      headline: `${hungry.name} is running low on food`,
      subline: `Pantry holds ${Math.floor(state.resources.meal)} meals and ${Math.floor(state.resources.raw_food)} raw food.`,
      actionHint: 'Cook meals at the campfire or harvest crops.',
      priority: 72,
      focusX: hungry.x,
      focusY: hungry.y,
      actorId: hungry.id,
      actorName: hungry.name,
      readableWithoutProfile: true,
    });
  }

  // Calm-session readable scenes (construction, crafting, cooking, social, research)
  for (const p of crew) {
    if (p.job.type === 'build' || p.job.type === 'repair') {
      candidates.push({
        id: `cue-shelter-${p.id}`,
        topicKey: `shelter:${p.id}`,
        category: 'shelter',
        headline: `${p.name} is building camp shelter`,
        subline: `${p.job.label} (${Math.round(p.rest)}% rest, ${Math.round(p.mood)}% mood).`,
        actionHint: 'Watch progress or queue adjacent walls.',
        priority: 46,
        focusX: p.x,
        focusY: p.y,
        actorId: p.id,
        actorName: p.name,
        readableWithoutProfile: true,
      });
    } else if (p.job.type === 'cook' || p.job.type === 'craft_weapon' || p.job.type === 'tailor' || p.job.type === 'workshop') {
      candidates.push({
        id: `cue-craft-${p.id}`,
        topicKey: `craft:${p.job.type}:${p.id}`,
        category: 'craft',
        headline: `${p.name} working at the bench`,
        subline: `${p.job.label} — materials in progress.`,
        actionHint: 'Inspect order progress or adjust targets.',
        priority: 44,
        focusX: p.x,
        focusY: p.y,
        actorId: p.id,
        actorName: p.name,
        readableWithoutProfile: true,
      });
    } else if (p.job.type === 'socialize' || p.job.type === 'hearth' || p.job.type === 'recreation' || p.job.type === 'play_pet') {
      candidates.push({
        id: `cue-social-${p.id}`,
        topicKey: `social:${p.id}`,
        category: 'social',
        headline: `${p.name} enjoying camp camaraderie`,
        subline: `${p.job.label} — mood at ${Math.round(p.mood)}%.`,
        actionHint: 'Enjoy the quiet moment or open chronicle.',
        priority: 38,
        focusX: p.x,
        focusY: p.y,
        actorId: p.id,
        actorName: p.name,
        readableWithoutProfile: true,
      });
    } else if (p.job.type === 'sow' || p.job.type === 'harvest' || p.job.type === 'mine' || p.job.type === 'chop' || p.job.type === 'research') {
      candidates.push({
        id: `cue-calm-${p.job.type}-${p.id}`,
        topicKey: `calm:${p.job.type}:${p.id}`,
        category: 'calm_life',
        headline: `${p.name}: ${p.job.label}`,
        subline: `Steady routine on Day ${state.day} (${Math.round(p.mood)}% mood).`,
        actionHint: 'No intervention needed — camp rhythm steady.',
        priority: 34,
        focusX: p.x,
        focusY: p.y,
        actorId: p.id,
        actorName: p.name,
        readableWithoutProfile: true,
      });
    }
  }

  return candidates;
}

export function selectOnMapSceneCue(
  state: GameState,
  extraCandidates: SceneCueCandidate[] = [],
  opts: { topicCooldownSeconds?: number; maxConsecutiveSameTopic?: number } = {}
): SceneReadabilityDecision {
  const mod = ensureUxAndContent18(state);
  const cooldown = opts.topicCooldownSeconds ?? 18;
  const maxConsecutive = opts.maxConsecutiveSameTopic ?? 1;

  const combined = [...collectOnMapSceneCandidates(state), ...extraCandidates];

  // Deduplicate by id, keeping highest priority, and enforce readability without opening profile
  const byId = new Map<string, SceneCueCandidate>();
  for (const cue of combined) {
    if (!cue.headline.trim() || !cue.subline.trim() || !cue.actionHint.trim()) continue;
    const normalized: SceneCueCandidate = { ...cue, readableWithoutProfile: true };
    const prev = byId.get(normalized.id);
    if (!prev || normalized.priority > prev.priority) {
      byId.set(normalized.id, normalized);
    }
  }

  // Deduplicate competing cues on the same topicKey (keep highest priority only)
  const byTopic = new Map<string, SceneCueCandidate>();
  const suppressedIds: string[] = [];
  for (const cue of Array.from(byId.values()).sort(
    (a, b) => b.priority - a.priority || a.id.localeCompare(b.id)
  )) {
    if (!byTopic.has(cue.topicKey)) {
      byTopic.set(cue.topicKey, cue);
    } else {
      suppressedIds.push(cue.id);
    }
  }

  const ranked = Array.from(byTopic.values()).sort(
    (a, b) => b.priority - a.priority || a.id.localeCompare(b.id)
  );

  if (ranked.length === 0) {
    return {
      primaryCue: null,
      suppressedCount: suppressedIds.length,
      suppressedIds,
      repeatedTopicBlocked: false,
      competingCalloutCount: 0,
      calmVarietyUsed: false,
    };
  }

  const recentlyShown = (topicKey: string): boolean => {
    const dir = mod.sceneDirector;
    if (dir.lastTopicKey === topicKey && dir.consecutiveSameTopic >= maxConsecutive) return true;
    return dir.history.some(
      (h) => h.topicKey === topicKey && state.gameTime - h.shownAt >= 0 && state.gameTime - h.shownAt < cooldown
    );
  };

  let chosen: SceneCueCandidate | null = null;
  let repeatedTopicBlocked = false;
  let calmVarietyUsed = false;

  for (let i = 0; i < ranked.length; i++) {
    const candidate = ranked[i];
    const isCritical = candidate.priority >= 90;
    if (!isCritical && recentlyShown(candidate.topicKey)) {
      repeatedTopicBlocked = true;
      suppressedIds.push(candidate.id);
      continue;
    }
    chosen = candidate;
    if (i > 0 && repeatedTopicBlocked) {
      calmVarietyUsed = true;
    }
    break;
  }

  // Fallback if all non-critical topics are on cooldown: pick the least-recently-shown topic
  if (!chosen) {
    const lastShownMap = new Map<string, number>();
    for (const h of mod.sceneDirector.history) {
      lastShownMap.set(h.topicKey, Math.max(lastShownMap.get(h.topicKey) ?? -Infinity, h.shownAt));
    }
    const sortedByFreshness = [...ranked].sort(
      (a, b) => (lastShownMap.get(a.topicKey) ?? -Infinity) - (lastShownMap.get(b.topicKey) ?? -Infinity)
    );
    chosen = sortedByFreshness[0];
    if (chosen.topicKey !== mod.sceneDirector.lastTopicKey) {
      calmVarietyUsed = true;
    }
  }

  // All other ranked cues are suppressed to guarantee zero competing callouts
  for (const cue of ranked) {
    if (cue.id !== chosen.id && !suppressedIds.includes(cue.id)) {
      suppressedIds.push(cue.id);
    }
  }

  const dir = mod.sceneDirector;
  if (dir.lastTopicKey === chosen.topicKey) {
    dir.consecutiveSameTopic += 1;
  } else {
    dir.consecutiveSameTopic = 1;
  }
  dir.lastCueId = chosen.id;
  dir.lastTopicKey = chosen.topicKey;
  dir.history.push({
    id: chosen.id,
    topicKey: chosen.topicKey,
    category: chosen.category,
    shownAt: state.gameTime,
  });
  if (dir.history.length > 24) {
    dir.history.splice(0, dir.history.length - 24);
  }

  return {
    primaryCue: chosen,
    suppressedCount: suppressedIds.length,
    suppressedIds,
    repeatedTopicBlocked,
    competingCalloutCount: 1,
    calmVarietyUsed,
  };
}

// ============================================================================
// RF-204 Implementation: Single-Event Map Priority + Idle-Reason Classifier
// ============================================================================

export function prioritizeSingleMapEvent(state: GameState): PrioritizedMapEvent | null {
  const queue: Array<Omit<PrioritizedMapEvent, 'queuedSecondaryCount'>> = [];
  const idx = getColonyIndex(state);
  const crew = presentColonyPawns(state);

  const hostiles = state.pawns.filter(hostile);
  if (hostiles.length > 0) {
    const h = hostiles[0];
    queue.push({
      id: `map-event-combat-${h.id}`,
      category: 'combat',
      severity: 'danger',
      priority: 100,
      title: hostiles.length === 1 ? 'Hostile Threat' : `${hostiles.length} Hostiles Approaching`,
      summary: state.pendingRaidNegotiation
        ? 'Negotiation window open before raid contact.'
        : 'Enemies spotted on the colony map.',
      nextAction: 'Draft colonists to cover or resolve parley.',
      focusX: h.x,
      focusY: h.y,
      actorId: h.id,
    });
  }

  const fire = idx.fireTiles.find((t) => (t.fire ?? 0) > 0);
  if (fire) {
    queue.push({
      id: `map-event-fire-${fire.x}-${fire.y}`,
      category: 'fire',
      severity: 'danger',
      priority: 98,
      title: 'Active Fire',
      summary: `${idx.fireTiles.length} tile(s) burning in camp.`,
      nextAction: 'Assign nearby healthy colonists to extinguish fire.',
      focusX: fire.x + 0.5,
      focusY: fire.y + 0.5,
    });
  }

  const patient = crew
    .filter((p) => p.downed || p.bleeding > 0)
    .sort((a, b) => Number(b.downed) - Number(a.downed) || b.bleeding - a.bleeding)[0];
  if (patient) {
    queue.push({
      id: `map-event-med-${patient.id}`,
      category: 'medical',
      severity: 'danger',
      priority: 95,
      title: `${patient.name} Needs Rescue`,
      summary: patient.downed ? 'Colonist is downed.' : `Active bleeding (${patient.bleeding.toFixed(1)} HP/s).`,
      nextAction: 'Dispatch doctor with medicine to stabilize.',
      focusX: patient.x,
      focusY: patient.y,
      actorId: patient.id,
    });
  }

  if (state.pendingEvent) {
    queue.push({
      id: `map-event-story-${state.pendingEvent.id}`,
      category: 'story',
      severity: 'warn',
      priority: 80,
      title: state.pendingEvent.title,
      summary: state.pendingEvent.story,
      nextAction: 'Open arrival event and choose a response.',
      focusX: state.pendingEvent.candidate.x,
      focusY: state.pendingEvent.candidate.y,
      actorId: state.pendingEvent.candidate.id,
    });
  }

  const hungry = crew.find((p) => p.food <= 25);
  if (hungry || (crew.length > 0 && state.resources.meal < 1 && state.resources.raw_food < 2)) {
    queue.push({
      id: 'map-event-food',
      category: 'supply',
      severity: 'warn',
      priority: 72,
      title: 'Food Shortage',
      summary: `${Math.floor(state.resources.meal)} meals, ${Math.floor(state.resources.raw_food)} raw food for ${crew.length} colonists.`,
      nextAction: 'Designate berry harvest, hunt wildlife, or cook meals.',
      focusX: hungry?.x,
      focusY: hungry?.y,
      actorId: hungry?.id,
    });
  }

  const blockedProject = state.autonomy?.projects.find((p) => p.status === 'blocked');
  if (blockedProject) {
    queue.push({
      id: `map-event-project-${blockedProject.id}`,
      category: 'project',
      severity: 'info',
      priority: 55,
      title: `Blocked Plan: ${blockedProject.goal}`,
      summary: blockedProject.blocked || 'Colony project needs materials or approval.',
      nextAction: 'Review Colony Plans or harvest missing materials.',
    });
  }

  if (queue.length === 0) return null;
  queue.sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
  return {
    ...queue[0],
    queuedSecondaryCount: queue.length - 1,
  };
}

export function classifyColonistActivityState(
  state: GameState,
  pawn: Pawn
): ColonistActivityClassification {
  const base = {
    pawnId: pawn.id,
    pawnName: pawn.name,
    focusX: pawn.x,
    focusY: pawn.y,
  };

  if (pawn.dead) {
    return {
      ...base,
      category: 'dead',
      isTransit: false,
      isActuallySleeping: false,
      isGenuinelyIdle: false,
      label: 'Fallen',
      idleReasonCode: 'none',
      idleReason: 'Colonist is deceased.',
      waitSecondsRemaining: 0,
      nextAction: pawn.buried ? 'Visit memorial grave.' : 'Build a grave and assign burial.',
    };
  }
  if (!isAtCamp(pawn) || state.activeExpeditions?.some((e) => e.pawnIds.includes(pawn.id))) {
    return {
      ...base,
      category: 'away',
      isTransit: true,
      isActuallySleeping: false,
      isGenuinelyIdle: false,
      label: 'Away on expedition',
      idleReasonCode: 'none',
      idleReason: 'Currently traveling off-map.',
      waitSecondsRemaining: 0,
      nextAction: 'Track progress on the World Map.',
    };
  }
  if (pawn.downed) {
    return {
      ...base,
      category: 'downed',
      isTransit: false,
      isActuallySleeping: false,
      isGenuinelyIdle: false,
      label: 'Downed — needs rescue',
      idleReasonCode: 'none',
      idleReason: 'Incapacitated.',
      waitSecondsRemaining: 0,
      nextAction: 'Send a healthy colonist to rescue to a bed.',
    };
  }
  if (pawn.mentalBreakUntil > state.gameTime) {
    return {
      ...base,
      category: 'mental_break',
      isTransit: false,
      isActuallySleeping: false,
      isGenuinelyIdle: false,
      label: `Mental break (${pawn.mentalBreakType ?? 'distressed'})`,
      idleReasonCode: 'none',
      idleReason: 'Unable to take orders during mental break.',
      waitSecondsRemaining: Math.max(0, Math.ceil(pawn.mentalBreakUntil - state.gameTime)),
      nextAction: 'Address mood root causes once calm.',
    };
  }
  if (pawn.drafted) {
    return {
      ...base,
      category: 'drafted',
      isTransit: pawn.path.length > 0,
      isActuallySleeping: false,
      isGenuinelyIdle: false,
      label: pawn.path.length > 0 ? 'Moving under draft' : 'Holding position (Drafted)',
      idleReasonCode: 'none',
      idleReason: 'Under direct manual combat command.',
      waitSecondsRemaining: 0,
      nextAction: 'Issue move/target order or undraft when safe.',
    };
  }

  // Strictly distinguish walking to bed vs actually sleeping in bed or on ground (RF-204)
  if (pawn.job.type === 'sleep') {
    if (!isResting(pawn)) {
      return {
        ...base,
        category: 'walking_to_bed',
        isTransit: true,
        isActuallySleeping: false,
        isGenuinelyIdle: false,
        label: 'Walking to bed',
        idleReasonCode: 'none',
        idleReason: 'In transit to assigned bunk — not yet asleep.',
        waitSecondsRemaining: 0,
        nextAction: 'Wait for arrival at bunk before rest recovery begins.',
      };
    }
    const onGround = pawn.job.targetX === undefined;
    return {
      ...base,
      category: onGround ? 'sleeping_on_ground' : 'sleeping_in_bed',
      isTransit: false,
      isActuallySleeping: true,
      isGenuinelyIdle: false,
      label: onGround ? 'Sleeping on ground' : 'Sleeping in bed',
      idleReasonCode: 'none',
      idleReason: onGround ? 'Resting on ground because no bed is available.' : 'Actively resting in bed.',
      waitSecondsRemaining: 0,
      nextAction: onGround ? 'Build an enclosed bed to eliminate ground-sleep penalty.' : 'Let colonist finish resting.',
    };
  }

  // Distinguish active transit-to-work vs performing work at site vs genuinely idle
  if (pawn.job.type !== 'idle') {
    const inTransit = pawn.job.type === 'move' || (pawn.path.length > 0 && outsideWorkReach(pawn));
    if (inTransit) {
      return {
        ...base,
        category: 'transit_to_work',
        isTransit: true,
        isActuallySleeping: false,
        isGenuinelyIdle: false,
        label: `In transit: ${pawn.job.label}`,
        idleReasonCode: 'none',
        idleReason: 'Walking to task destination — NOT idle.',
        waitSecondsRemaining: 0,
        nextAction: 'Let colonist reach destination to begin task.',
      };
    }
    return {
      ...base,
      category: 'actively_working',
      isTransit: false,
      isActuallySleeping: false,
      isGenuinelyIdle: false,
      label: pawn.job.label,
      idleReasonCode: 'none',
      idleReason: 'Actively performing assigned task.',
      waitSecondsRemaining: 0,
      nextAction: 'Monitor task progress.',
    };
  }

  // Genuinely idle — determine exact specific reason, proven wait time, and concrete next action
  const waitSecondsRemaining = Math.max(0, Math.ceil((pawn.idleWaitUntil ?? 0) - state.gameTime));

  if (waitSecondsRemaining > 0) {
    return {
      ...base,
      category: 'genuinely_idle',
      isTransit: false,
      isActuallySleeping: false,
      isGenuinelyIdle: true,
      label: 'Taking a breather',
      idleReasonCode: 'recovery_breather',
      idleReason: `Short breather between shifts (${waitSecondsRemaining}s remaining).`,
      waitSecondsRemaining,
      nextAction: `Wait ${waitSecondsRemaining}s or assign an urgent manual order.`,
    };
  }

  const unburiedFallen = state.pawns.find((c) => c.dead && c.faction === 'colony' && isAtCamp(c) && !c.buried);
  if (unburiedFallen && !handsFreeActive(state)) {
    return {
      ...base,
      category: 'genuinely_idle',
      isTransit: false,
      isActuallySleeping: false,
      isGenuinelyIdle: true,
      label: 'Idle — awaiting burial order',
      idleReasonCode: 'awaiting_burial_policy',
      idleReason: `${unburiedFallen.name} awaits burial and Hands-Free is off.`,
      waitSecondsRemaining: 0,
      nextAction: 'Build an empty grave or enable Hands-Free.',
    };
  }

  if (state.autonomy) {
    const { policy, projects } = state.autonomy;
    const lowWood = state.resources.wood <= policy.reserve && policy.woodTarget > 0;
    const blocked = projects.find((p) => p.status === 'blocked' && p.blocked);
    if (blocked) {
      return {
        ...base,
        category: 'genuinely_idle',
        isTransit: false,
        isActuallySleeping: false,
        isGenuinelyIdle: true,
        label: 'Idle — plan blocked',
        idleReasonCode: 'blocked_project',
        idleReason: blocked.blocked!,
        waitSecondsRemaining: 0,
        nextAction: 'Resolve the blocked Colony Plan or harvest required materials.',
      };
    }
    if (lowWood && policy.overrides.wood === 'manual') {
      return {
        ...base,
        category: 'genuinely_idle',
        isTransit: false,
        isActuallySleeping: false,
        isGenuinelyIdle: true,
        label: 'Idle — wood set to manual',
        idleReasonCode: 'low_wood_manual_override',
        idleReason: 'Timber reserve is low, but wood chopping is locked to manual override.',
        waitSecondsRemaining: 0,
        nextAction: 'Mark trees to chop or switch wood override back to automatic.',
      };
    }
    if (lowWood && policy.overrides.wood === 'ask') {
      return {
        ...base,
        category: 'genuinely_idle',
        isTransit: false,
        isActuallySleeping: false,
        isGenuinelyIdle: true,
        label: 'Idle — awaiting timber approval',
        idleReasonCode: 'low_wood_review_plan',
        idleReason: 'Timber plan requires player approval before cutting.',
        waitSecondsRemaining: 0,
        nextAction: 'Open Colony Plans and approve the timber harvest.',
      };
    }
  }

  const idx = getColonyIndex(state);
  if (pawn.roles.researcher && (idx.structureTiles.research_bench?.length ?? 0) > 0 && !state.research.activeTech) {
    return {
      ...base,
      category: 'genuinely_idle',
      isTransit: false,
      isActuallySleeping: false,
      isGenuinelyIdle: true,
      label: 'Idle — no research selected',
      idleReasonCode: 'no_research_topic',
      idleReason: 'Research Bench is ready, but no technology is queued.',
      waitSecondsRemaining: 0,
      nextAction: 'Open Research and pick a technology to study.',
    };
  }

  const hasOpenDesignations = state.tiles.some((row) =>
    row.some((t) => t.designation !== 'none' || t.blueprint !== null)
  );
  if (!hasOpenDesignations) {
    return {
      ...base,
      category: 'genuinely_idle',
      isTransit: false,
      isActuallySleeping: false,
      isGenuinelyIdle: true,
      label: 'Idle — no open orders',
      idleReasonCode: 'no_open_designations',
      idleReason: 'All blueprints, harvests, and mining orders are complete.',
      waitSecondsRemaining: 0,
      nextAction: 'Queue a new structure, grow zone, or resource designation.',
    };
  }

  return {
    ...base,
    category: 'genuinely_idle',
    isTransit: false,
    isActuallySleeping: false,
    isGenuinelyIdle: true,
    label: 'Idle — awaiting matching role task',
    idleReasonCode: 'awaiting_shift_window',
    idleReason: `No reachable task matches ${pawn.name}'s enabled roles right now.`,
    waitSecondsRemaining: 0,
    nextAction: `Enable another role for ${pawn.name} or designate nearby work.`,
  };
}

export function buildMapPriorityAndIdleReport(state: GameState): MapPriorityAndIdleReport {
  const colonists = activeColonyPawns(state).map((p) => classifyColonistActivityState(state, p));
  return {
    primaryEvent: prioritizeSingleMapEvent(state),
    colonists,
    counts: {
      inTransitCount: colonists.filter((c) => c.category === 'transit_to_work').length,
      workingCount: colonists.filter((c) => c.category === 'actively_working').length,
      walkingToBedCount: colonists.filter((c) => c.category === 'walking_to_bed').length,
      sleepingCount: colonists.filter(
        (c) => c.category === 'sleeping_in_bed' || c.category === 'sleeping_on_ground'
      ).length,
      genuinelyIdleCount: colonists.filter((c) => c.isGenuinelyIdle).length,
    },
  };
}

// ============================================================================
// RF-216 Implementation: Mood-Drop Root-Cause Explainer
// ============================================================================

function mapThoughtToRecovery(label: string, id: string): {
  sourceSummary: string;
  recoveryAction: string;
  actionTarget: MoodDropCause['actionTarget'];
} {
  const text = `${id} ${label}`.toLowerCase();
  if (/(cold|freez|chill|hypotherm)/.test(text)) {
    return {
      sourceSummary: `Cold exposure triggered "${label}".`,
      recoveryAction: 'Build a campfire or heater indoors and tailor a patch coat or parka.',
      actionTarget: { kind: 'build', structure: 'heater' },
    };
  }
  if (/(heat|hot|sweat|burn)/.test(text)) {
    return {
      sourceSummary: `Heat stress triggered "${label}".`,
      recoveryAction: 'Build an indoor cooler and tailor a sun wrap.',
      actionTarget: { kind: 'build', structure: 'cooler' },
    };
  }
  if (/(rain|wet|soak)/.test(text)) {
    return {
      sourceSummary: `Outdoor rain soaked the colonist ("${label}").`,
      recoveryAction: 'Move work under enclosed roofed shelter until rain clears.',
      actionTarget: { kind: 'build', structure: 'wood_wall' },
    };
  }
  if (/(dark|night|shadow|eclipse)/.test(text)) {
    return {
      sourceSummary: `Working in unlit space caused "${label}".`,
      recoveryAction: 'Place a torch or standing lamp near work and sleeping areas.',
      actionTarget: { kind: 'build', structure: 'torch' },
    };
  }
  if (/(hungr|starv|raw food|ate without)/.test(text)) {
    return {
      sourceSummary: `Meal quality or hunger caused "${label}".`,
      recoveryAction: 'Cook meals at a stove/campfire and place a dining table.',
      actionTarget: { kind: 'cook' },
    };
  }
  if (/(sleep|ground|tired|exhaust|bed)/.test(text)) {
    return {
      sourceSummary: `Poor rest conditions caused "${label}".`,
      recoveryAction: 'Build a bed inside an enclosed room so they can sleep indoors.',
      actionTarget: { kind: 'build', structure: 'bed' },
    };
  }
  if (/(filth|dirty|ugly|blood|corpse|unburied)/.test(text)) {
    return {
      sourceSummary: `Unsanitary surroundings caused "${label}".`,
      recoveryAction: 'Clean camp filth and bury any unburied bodies in graves.',
      actionTarget: { kind: 'clean' },
    };
  }
  if (/(grief|mourn|death|lost|died)/.test(text)) {
    return {
      sourceSummary: `Recent colony loss caused "${label}".`,
      recoveryAction: 'Build a memorial grave, serve Ember Porridge, and allow hearth rest.',
      actionTarget: { kind: 'build', structure: 'grave' },
    };
  }
  if (/(pain|wound|injur|sick|ill|bleed)/.test(text)) {
    return {
      sourceSummary: `Physical injury or illness caused "${label}".`,
      recoveryAction: 'Tend wounds with medicine and let them rest in a Med Bed.',
      actionTarget: { kind: 'tend' },
    };
  }
  if (/(insult|fight|rival|argument|betray|promise)/.test(text)) {
    return {
      sourceSummary: `Interpersonal tension caused "${label}".`,
      recoveryAction: 'Separate conflicting shifts or host a shared hearth gathering.',
      actionTarget: { kind: 'social' },
    };
  }
  return {
    sourceSummary: `Active negative mood modifier: "${label}".`,
    recoveryAction: 'Relieve workload briefly and provide cooked meals, warm shelter, and recreation.',
    actionTarget: { kind: 'inspect' },
  };
}

export function explainMoodDrops(state: GameState, pawn: Pawn): MoodExplanationReport {
  const causes: MoodDropCause[] = [];

  // 1. Negative Thoughts
  for (const t of pawn.thoughts ?? []) {
    if (t.moodDelta >= 0 || (t.expiresAt > 0 && t.expiresAt < state.gameTime)) continue;
    const mapped = mapThoughtToRecovery(t.label, t.id);
    const matchedHistory = (state.eventHistory ?? []).find(
      (ev) =>
        (ev.actorIds?.includes(pawn.id) || ev.actorId === pawn.id) &&
        ev.detail.toLowerCase().includes(t.label.toLowerCase().slice(0, 12))
    );
    causes.push({
      id: `thought:${t.id}`,
      category: 'thought',
      label: t.label,
      delta: t.moodDelta,
      sourceEventId: matchedHistory?.id,
      sourceSummary: matchedHistory
        ? `${mapped.sourceSummary} (Day ${matchedHistory.day}: ${matchedHistory.title})`
        : mapped.sourceSummary,
      recoveryAction: mapped.recoveryAction,
      actionTarget: mapped.actionTarget,
    });
  }

  // 2. Negative Memories
  for (const m of pawn.memories ?? []) {
    if (m.moodDelta >= 0 || (m.expiresAt > 0 && m.expiresAt < state.gameTime)) continue;
    const mapped = mapThoughtToRecovery(m.summary, m.kind);
    causes.push({
      id: `memory:${m.id}`,
      category: 'memory',
      label: m.summary,
      delta: m.moodDelta,
      sourceEventId: m.eventId,
      sourceSummary: `Day ${m.day} memory${m.otherName ? ` involving ${m.otherName}` : ''}: ${m.summary}`,
      recoveryAction:
        m.kind === 'grief' || m.kind === 'witnessed_death'
          ? 'Build a grave for the fallen and serve comfort meals like Ember Porridge.'
          : m.kind === 'broken_promise'
            ? 'Complete active colony promises to rebuild trust.'
            : mapped.recoveryAction,
      actionTarget: mapped.actionTarget,
    });
  }

  // 3. Direct Need Deficits (food, rest, joy, social, comfort)
  if (pawn.food < 35) {
    const delta = pawn.food < 15 ? -18 : -10;
    causes.push({
      id: 'need:food',
      category: 'need_food',
      label: pawn.food < 15 ? 'Starving' : 'Hungry',
      delta,
      sourceSummary: `Food dropped to ${Math.round(pawn.food)}% (${Math.floor(state.resources.meal)} meals in stock).`,
      recoveryAction:
        state.resources.meal > 0
          ? `Let ${pawn.name} eat a prepared meal right away.`
          : 'Cook meals at a stove/campfire or harvest nearby berries.',
      actionTarget: { kind: 'cook', focusX: pawn.x, focusY: pawn.y },
    });
  }
  if (pawn.rest < 35) {
    const delta = pawn.rest < 15 ? -16 : -8;
    causes.push({
      id: 'need:rest',
      category: 'need_rest',
      label: pawn.rest < 15 ? 'Exhausted' : 'Tired',
      delta,
      sourceSummary: `Rest dropped to ${Math.round(pawn.rest)}%.`,
      recoveryAction: 'Ensure an enclosed bed is available and let them sleep.',
      actionTarget: { kind: 'rest', structure: 'bed', focusX: pawn.x, focusY: pawn.y },
    });
  }
  if ((pawn.joy ?? 60) < 35) {
    causes.push({
      id: 'need:joy',
      category: 'need_joy',
      label: 'Recreation Deprived',
      delta: -8,
      sourceSummary: `Recreation need fell to ${Math.round(pawn.joy ?? 0)}%.`,
      recoveryAction: 'Build a Horseshoe Pin or dining table and allow leisure time.',
      actionTarget: { kind: 'build', structure: 'horseshoe_pin' },
    });
  }
  if ((pawn.social ?? 60) < 35) {
    causes.push({
      id: 'need:social',
      category: 'need_social',
      label: 'Lonely',
      delta: -6,
      sourceSummary: `Social fulfillment dropped to ${Math.round(pawn.social ?? 0)}%.`,
      recoveryAction: 'Share meals around a campfire or table with other settlers.',
      actionTarget: { kind: 'social', structure: 'table' },
    });
  }
  if ((pawn.comfort ?? 60) < 35) {
    causes.push({
      id: 'need:comfort',
      category: 'need_comfort',
      label: 'Uncomfortable',
      delta: -5,
      sourceSummary: `Physical comfort is low (${Math.round(pawn.comfort ?? 0)}%).`,
      recoveryAction: 'Provide beds, tables, and indoor flooring in living spaces.',
      actionTarget: { kind: 'build', structure: 'bed' },
    });
  }

  // 4. Direct Weather Exposure
  if (state.weather.type === 'cold_snap' && warmth(pawn) < 7) {
    causes.push({
      id: 'weather:cold_snap',
      category: 'weather',
      label: 'Cold Snap Exposure',
      delta: -10,
      sourceSummary: `Active cold snap while ${pawn.name} lacks an insulated coat (+${warmth(pawn)}°C warmth).`,
      recoveryAction: 'Build an indoor heater/campfire and tailor a Patch Coat or Quilted Parka.',
      actionTarget: { kind: 'weather_gear', structure: 'heater' },
    });
  } else if (state.weather.type === 'heatwave' && sunProtection(pawn) <= 0) {
    causes.push({
      id: 'weather:heatwave',
      category: 'weather',
      label: 'Heatwave Stress',
      delta: -9,
      sourceSummary: `Active heatwave while ${pawn.name} has no sun wrap.`,
      recoveryAction: 'Build a cooler indoors and tailor a Sun Wrap.',
      actionTarget: { kind: 'weather_gear', structure: 'cooler' },
    });
  } else if (state.weather.type === 'rain') {
    causes.push({
      id: 'weather:rain',
      category: 'weather',
      label: 'Soaked by Rain',
      delta: -4,
      sourceSummary: 'Ongoing rain lowers outdoor mood.',
      recoveryAction: 'Prioritize indoor work or wait for rain to pass.',
      actionTarget: { kind: 'build', structure: 'wood_wall' },
    });
  } else if (state.weather.type === 'eclipse') {
    causes.push({
      id: 'weather:eclipse',
      category: 'weather',
      label: 'Eerie Eclipse Darkness',
      delta: -5,
      sourceSummary: 'Solar eclipse darkened the colony sky.',
      recoveryAction: 'Keep torches and standing lamps lit around work zones.',
      actionTarget: { kind: 'build', structure: 'lamp' },
    });
  }

  // 5. Injury, Bleeding & Illness
  if (pawn.bleeding > 0 || pawn.hp < pawn.maxHp * 0.85) {
    const severe = pawn.bleeding > 0 || pawn.hp < pawn.maxHp * 0.5;
    causes.push({
      id: 'health:pain',
      category: 'injury_illness',
      label: severe ? 'Severe Pain' : 'Wounded',
      delta: severe ? -14 : -7,
      sourceSummary: `Health at ${Math.ceil(pawn.hp)}/${pawn.maxHp} HP${pawn.bleeding > 0 ? ` and bleeding ${pawn.bleeding.toFixed(1)} HP/s` : ''}.`,
      recoveryAction: 'Assign a doctor to tend wounds with medicine and rest in a Med Bed.',
      actionTarget: { kind: 'tend', structure: 'med_bed', focusX: pawn.x, focusY: pawn.y },
    });
  }
  if (pawn.illness) {
    causes.push({
      id: `health:illness:${pawn.illness.name}`,
      category: 'injury_illness',
      label: `Illness: ${pawn.illness.name}`,
      delta: -8,
      sourceSummary: `${pawn.illness.name} severity ${Math.round(pawn.illness.severity * 100)}% vs immunity ${Math.round(pawn.illness.immunity * 100)}%.`,
      recoveryAction: 'Tend regularly with medicine and keep patient resting in a Med Bed.',
      actionTarget: { kind: 'tend', structure: 'med_bed', focusX: pawn.x, focusY: pawn.y },
    });
  }

  // 6. Negative Relationships (Rivals)
  const relMap = state.relationships?.[pawn.id];
  if (relMap) {
    for (const [otherId, edge] of Object.entries(relMap)) {
      if (edge.status === 'rival' || edge.opinion <= -20) {
        const other = state.pawns.find((p) => p.id === otherId);
        if (!other || other.dead) continue;
        causes.push({
          id: `relation:${otherId}`,
          category: 'relationship',
          label: `Rivalry with ${other.name}`,
          delta: edge.opinion <= -50 ? -8 : -4,
          sourceSummary: `Opinion of ${other.name} is ${edge.opinion} (${edge.status}).`,
          recoveryAction: `Assign ${pawn.name} and ${other.name} to separate work areas or foster positive hearth chats.`,
          actionTarget: { kind: 'social', focusX: other.x, focusY: other.y },
        });
      }
    }
  }

  causes.sort((a, b) => a.delta - b.delta || a.id.localeCompare(b.id));
  const totalNegativeDelta = causes.reduce((sum, c) => sum + c.delta, 0);
  const allCausesMapped = causes.every(
    (c) => c.sourceSummary.trim().length > 0 && c.recoveryAction.trim().length > 0
  );

  return {
    pawnId: pawn.id,
    pawnName: pawn.name,
    currentMood: Math.round(pawn.mood),
    targetMood: Math.round(pawn.targetMood),
    moodTrend: Math.round(pawn.targetMood - pawn.mood),
    totalNegativeDelta,
    causes,
    primaryCause: causes[0] ?? null,
    allCausesMapped,
  };
}

// ============================================================================
// RF-245 & RF-318 Implementation: Versioned Content-Pack & Schema Registry
// ============================================================================

function buildCoreRegistryBase(): {
  materials: Record<string, ContentMaterialDef>;
  recipes: Record<string, ContentRecipeDef>;
  structures: Record<string, ContentStructureDef>;
  stories: Record<string, ContentStoryDef>;
} {
  const materials: Record<string, ContentMaterialDef> = {
    wood: { id: 'wood', name: 'Wood', stackLimit: 500, baseValue: 2, tags: ['fuel', 'structural'], schemaVersion: CURRENT_CONTENT_SCHEMA_VERSION, packId: 'core' },
    steel: { id: 'steel', name: 'Steel', stackLimit: 500, baseValue: 5, tags: ['metal', 'structural'], schemaVersion: CURRENT_CONTENT_SCHEMA_VERSION, packId: 'core' },
    stone: { id: 'stone', name: 'Stone', stackLimit: 500, baseValue: 3, tags: ['mineral', 'structural'], schemaVersion: CURRENT_CONTENT_SCHEMA_VERSION, packId: 'core' },
    raw_food: { id: 'raw_food', name: 'Raw Food', stackLimit: 400, baseValue: 2, tags: ['edible'], schemaVersion: CURRENT_CONTENT_SCHEMA_VERSION, packId: 'core' },
    meal: { id: 'meal', name: 'Meal', stackLimit: 200, baseValue: 6, tags: ['cooked', 'edible'], schemaVersion: CURRENT_CONTENT_SCHEMA_VERSION, packId: 'core' },
    medicine: { id: 'medicine', name: 'Medicine', stackLimit: 100, baseValue: 18, tags: ['medical'], schemaVersion: CURRENT_CONTENT_SCHEMA_VERSION, packId: 'core' },
    silver: { id: 'silver', name: 'Silver', stackLimit: 9999, baseValue: 1, tags: ['currency'], schemaVersion: CURRENT_CONTENT_SCHEMA_VERSION, packId: 'core' },
  };

  const coreRecipes: Record<string, ContentRecipeDef> = {};
  for (const dishId of dishes) {
    const r = recipes[dishId];
    coreRecipes[dishId] = {
      id: dishId,
      name: r.name,
      inputs: { raw_food: r.raw },
      outputId: 'meal',
      outputAmount: 1,
      workSeconds: r.work,
      schemaVersion: CURRENT_CONTENT_SCHEMA_VERSION,
      packId: 'core',
    };
  }

  const coreStructures: Record<string, ContentStructureDef> = {};
  for (const [id, def] of Object.entries(STRUCTURES)) {
    const cost: Record<string, number> = {};
    for (const [k, v] of Object.entries(def.cost)) {
      if (typeof v === 'number' && v > 0) cost[k] = v;
    }
    coreStructures[id] = {
      id,
      name: def.name,
      category: def.category,
      cost,
      maxHp: def.maxHp,
      work: def.work,
      schemaVersion: CURRENT_CONTENT_SCHEMA_VERSION,
      packId: 'core',
    };
  }

  const coreStories: Record<string, ContentStoryDef> = {
    first_light: {
      id: 'first_light',
      title: 'First Light',
      minDay: 1,
      stages: ['rex_wrench', 'lamp_setup', 'signal_reply', 'stranger_choice', 'aftermath_open'],
      schemaVersion: CURRENT_CONTENT_SCHEMA_VERSION,
      packId: 'core',
    },
  };

  return {
    materials,
    recipes: coreRecipes,
    structures: coreStructures,
    stories: coreStories,
  };
}

export interface MigratedContentPackResult {
  ok: boolean;
  pack?: {
    packId: string;
    version: string;
    originalSchemaVersion: number;
    schemaVersion: number;
    loadOrder: number;
    dependsOn: string[];
    overrides: boolean;
    materials: ContentMaterialDef[];
    recipes: ContentRecipeDef[];
    structures: ContentStructureDef[];
    stories: ContentStoryDef[];
  };
  issues: PackValidationIssue[];
  migratedFromLegacy: boolean;
  usedForwardCompat: boolean;
}

function extractForwardExtras(
  raw: Record<string, unknown>,
  knownKeys: ReadonlySet<string>
): Record<string, unknown> | undefined {
  const extras: Record<string, unknown> = {};
  let hasAny = false;
  for (const [k, v] of Object.entries(raw)) {
    if (!knownKeys.has(k)) {
      extras[k] = v;
      hasAny = true;
    }
  }
  return hasAny ? extras : undefined;
}

export function migrateContentPack(rawPack: unknown): MigratedContentPackResult {
  const issues: PackValidationIssue[] = [];
  if (!rawPack || typeof rawPack !== 'object') {
    issues.push({
      severity: 'error',
      packId: 'unknown',
      code: 'INVALID_PACK',
      message: 'Content pack must be a JSON object.',
    });
    return { ok: false, issues, migratedFromLegacy: false, usedForwardCompat: false };
  }

  const p = rawPack as Partial<ContentPackInput>;
  const packId = typeof p.packId === 'string' ? p.packId.trim() : '';
  const version = typeof p.version === 'string' ? p.version.trim() : '';
  const schemaVersion = typeof p.schemaVersion === 'number' ? p.schemaVersion : NaN;

  if (!packId || !/^[a-z0-9_-]{2,48}$/i.test(packId)) {
    issues.push({
      severity: 'error',
      packId: packId || 'unknown',
      code: 'INVALID_PACK',
      message: 'packId must be 2-48 alphanumeric/dash/underscore characters.',
    });
    return { ok: false, issues, migratedFromLegacy: false, usedForwardCompat: false };
  }
  if (!version) {
    issues.push({
      severity: 'error',
      packId,
      code: 'INVALID_PACK',
      message: 'version is required.',
    });
    return { ok: false, issues, migratedFromLegacy: false, usedForwardCompat: false };
  }
  if (!Number.isInteger(schemaVersion) || schemaVersion < 1) {
    issues.push({
      severity: 'error',
      packId,
      code: 'INVALID_SCHEMA',
      message: `Unsupported schemaVersion "${String(p.schemaVersion)}".`,
    });
    return { ok: false, issues, migratedFromLegacy: false, usedForwardCompat: false };
  }

  let migratedFromLegacy = false;
  let usedForwardCompat = false;
  if (schemaVersion < CURRENT_CONTENT_SCHEMA_VERSION) {
    migratedFromLegacy = true;
    issues.push({
      severity: 'warn',
      packId,
      code: 'MIGRATED_FROM_V1',
      message: `Migrated pack "${packId}" from schema v${schemaVersion} to v${CURRENT_CONTENT_SCHEMA_VERSION}.`,
    });
  } else if (schemaVersion > CURRENT_CONTENT_SCHEMA_VERSION) {
    usedForwardCompat = true;
    issues.push({
      severity: 'warn',
      packId,
      code: 'FORWARD_SCHEMA_COMPAT',
      message: `Loaded future schema v${schemaVersion} pack "${packId}" in forward-compatibility mode (v${CURRENT_CONTENT_SCHEMA_VERSION}).`,
    });
  }

  const materials: ContentMaterialDef[] = [];
  const matKnown = new Set(['id', 'name', 'stackLimit', 'maxStack', 'baseValue', 'value', 'tags']);
  for (const raw of p.materials ?? []) {
    if (!raw || typeof raw !== 'object') {
      issues.push({ severity: 'error', packId, domain: 'materials', code: 'INVALID_SCHEMA', message: 'Material entry is not an object.' });
      continue;
    }
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    // v1 -> v2 field migration: maxStack -> stackLimit, value -> baseValue
    const stackLimit = Number(raw.stackLimit ?? raw.maxStack ?? 100);
    const baseValue = Number(raw.baseValue ?? raw.value ?? 1);
    const tags = Array.isArray(raw.tags) ? raw.tags.filter((t): t is string => typeof t === 'string') : [];
    if (!id || !name || !Number.isFinite(stackLimit) || stackLimit <= 0 || !Number.isFinite(baseValue) || baseValue < 0) {
      issues.push({ severity: 'error', packId, domain: 'materials', itemId: id || undefined, code: 'INVALID_SCHEMA', message: `Invalid material "${id || 'unnamed'}".` });
      continue;
    }
    const extras = usedForwardCompat ? extractForwardExtras(raw, matKnown) : undefined;
    materials.push({
      id,
      name,
      stackLimit: Math.floor(stackLimit),
      baseValue,
      tags,
      schemaVersion: CURRENT_CONTENT_SCHEMA_VERSION,
      packId,
      ...(extras ? { _forwardExtensions: extras } : {}),
    });
  }

  const outRecipes: ContentRecipeDef[] = [];
  const recKnown = new Set(['id', 'name', 'inputs', 'cost', 'outputId', 'outputAmount', 'yield', 'workSeconds', 'duration', 'substitutes']);
  for (const raw of p.recipes ?? []) {
    if (!raw || typeof raw !== 'object') {
      issues.push({ severity: 'error', packId, domain: 'recipes', code: 'INVALID_SCHEMA', message: 'Recipe entry is not an object.' });
      continue;
    }
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    // v1 -> v2 field migration: cost -> inputs, duration -> workSeconds, yield -> outputAmount
    const rawInputs = (raw.inputs ?? raw.cost) as Record<string, unknown> | undefined;
    const outputId = typeof raw.outputId === 'string' ? raw.outputId.trim() : 'meal';
    const outputAmount = Number(raw.outputAmount ?? raw.yield ?? 1);
    const workSeconds = Number(raw.workSeconds ?? raw.duration ?? 3);
    const inputs: Record<string, number> = {};
    if (rawInputs && typeof rawInputs === 'object') {
      for (const [k, v] of Object.entries(rawInputs)) {
        const n = Number(v);
        if (Number.isFinite(n) && n > 0) inputs[k] = n;
      }
    }
    if (!id || !name || Object.keys(inputs).length === 0 || !Number.isFinite(workSeconds) || workSeconds <= 0 || !Number.isFinite(outputAmount) || outputAmount <= 0) {
      issues.push({ severity: 'error', packId, domain: 'recipes', itemId: id || undefined, code: 'INVALID_SCHEMA', message: `Invalid recipe "${id || 'unnamed'}".` });
      continue;
    }
    const substitutes =
      raw.substitutes && typeof raw.substitutes === 'object'
        ? (raw.substitutes as Record<string, string[]>)
        : undefined;
    const extras = usedForwardCompat ? extractForwardExtras(raw, recKnown) : undefined;
    outRecipes.push({
      id,
      name,
      inputs,
      outputId,
      outputAmount,
      workSeconds,
      substitutes,
      schemaVersion: CURRENT_CONTENT_SCHEMA_VERSION,
      packId,
      ...(extras ? { _forwardExtensions: extras } : {}),
    });
  }

  const outStructures: ContentStructureDef[] = [];
  const structKnown = new Set(['id', 'name', 'category', 'cost', 'maxHp', 'hp', 'work']);
  for (const raw of p.structures ?? []) {
    if (!raw || typeof raw !== 'object') {
      issues.push({ severity: 'error', packId, domain: 'structures', code: 'INVALID_SCHEMA', message: 'Structure entry is not an object.' });
      continue;
    }
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    const category = typeof raw.category === 'string' ? raw.category.trim() : 'structure';
    const maxHp = Number(raw.maxHp ?? raw.hp ?? 100);
    const work = Number(raw.work ?? 3);
    const rawCost = raw.cost as Record<string, unknown> | undefined;
    const cost: Record<string, number> = {};
    if (rawCost && typeof rawCost === 'object') {
      for (const [k, v] of Object.entries(rawCost)) {
        const n = Number(v);
        if (Number.isFinite(n) && n > 0) cost[k] = n;
      }
    }
    if (!id || !name || !Number.isFinite(maxHp) || maxHp <= 0 || !Number.isFinite(work) || work <= 0) {
      issues.push({ severity: 'error', packId, domain: 'structures', itemId: id || undefined, code: 'INVALID_SCHEMA', message: `Invalid structure "${id || 'unnamed'}".` });
      continue;
    }
    const extras = usedForwardCompat ? extractForwardExtras(raw, structKnown) : undefined;
    outStructures.push({
      id,
      name,
      category,
      cost,
      maxHp,
      work,
      schemaVersion: CURRENT_CONTENT_SCHEMA_VERSION,
      packId,
      ...(extras ? { _forwardExtensions: extras } : {}),
    });
  }

  const outStories: ContentStoryDef[] = [];
  const storyKnown = new Set(['id', 'title', 'minDay', 'triggerDay', 'stages', 'cargoRewards']);
  for (const raw of p.stories ?? []) {
    if (!raw || typeof raw !== 'object') {
      issues.push({ severity: 'error', packId, domain: 'stories', code: 'INVALID_SCHEMA', message: 'Story entry is not an object.' });
      continue;
    }
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    const title = typeof raw.title === 'string' ? raw.title.trim() : '';
    const minDay = Number(raw.minDay ?? raw.triggerDay ?? 1);
    const stages = Array.isArray(raw.stages) ? raw.stages.filter((s): s is string => typeof s === 'string' && s.trim().length > 0) : [];
    if (!id || !title || !Number.isFinite(minDay) || minDay < 1 || stages.length === 0) {
      issues.push({ severity: 'error', packId, domain: 'stories', itemId: id || undefined, code: 'INVALID_SCHEMA', message: `Invalid story "${id || 'unnamed'}".` });
      continue;
    }
    const extras = usedForwardCompat ? extractForwardExtras(raw, storyKnown) : undefined;
    outStories.push({
      id,
      title,
      minDay: Math.floor(minDay),
      stages,
      schemaVersion: CURRENT_CONTENT_SCHEMA_VERSION,
      packId,
      ...(extras ? { _forwardExtensions: extras } : {}),
    });
  }

  const hasErrors = issues.some((i) => i.severity === 'error');
  if (hasErrors) {
    return { ok: false, issues, migratedFromLegacy, usedForwardCompat };
  }

  return {
    ok: true,
    pack: {
      packId,
      version,
      originalSchemaVersion: schemaVersion,
      schemaVersion: CURRENT_CONTENT_SCHEMA_VERSION,
      loadOrder: typeof p.loadOrder === 'number' && Number.isFinite(p.loadOrder) ? p.loadOrder : 100,
      dependsOn: Array.isArray(p.dependsOn) ? p.dependsOn.filter((d): d is string => typeof d === 'string') : [],
      overrides: Boolean(p.overrides),
      materials,
      recipes: outRecipes,
      structures: outStructures,
      stories: outStories,
    },
    issues,
    migratedFromLegacy,
    usedForwardCompat,
  };
}

export function validateAndLoadContentPacks(
  state: GameState,
  rawPacks: unknown[]
): ContentRegistrySnapshot {
  const mod = ensureUxAndContent18(state);
  const previousHealthy = mod.contentRegistry.activeSnapshot;
  const base = buildCoreRegistryBase();

  const issues: PackValidationIssue[] = [];
  const disabledPackIds: string[] = [];
  const parsedPacks = new Map<string, NonNullable<MigratedContentPackResult['pack']>>();
  let migratedCount = 0;
  let forwardCompatCount = 0;

  for (const raw of rawPacks) {
    const res = migrateContentPack(raw);
    issues.push(...res.issues);
    if (!res.ok || !res.pack) {
      const id =
        raw && typeof raw === 'object' && typeof (raw as { packId?: unknown }).packId === 'string'
          ? (raw as { packId: string }).packId
          : 'invalid-pack';
      disabledPackIds.push(id);
      continue;
    }
    if (parsedPacks.has(res.pack.packId)) {
      issues.push({
        severity: 'error',
        packId: res.pack.packId,
        code: 'ID_CONFLICT',
        message: `Duplicate packId "${res.pack.packId}" rejected.`,
      });
      disabledPackIds.push(res.pack.packId);
      continue;
    }
    if (res.migratedFromLegacy) migratedCount++;
    if (res.usedForwardCompat) forwardCompatCount++;
    parsedPacks.set(res.pack.packId, res.pack);
  }

  // Deterministic topological sort by dependsOn, tie-broken by (loadOrder ASC, packId ASC)
  const ordered: Array<NonNullable<MigratedContentPackResult['pack']>> = [];
  const remaining = new Map(parsedPacks);

  // Drop packs with missing external dependencies first
  for (const [id, pack] of Array.from(remaining.entries())) {
    const missing = pack.dependsOn.filter((dep) => dep !== 'core' && !parsedPacks.has(dep));
    if (missing.length > 0) {
      issues.push({
        severity: 'error',
        packId: id,
        code: 'MISSING_DEPENDENCY',
        message: `Pack "${id}" requires missing dependencies: ${missing.join(', ')}.`,
      });
      disabledPackIds.push(id);
      remaining.delete(id);
    }
  }

  const resolvedIds = new Set<string>(['core']);
  while (remaining.size > 0) {
    const ready = Array.from(remaining.values())
      .filter((pack) => pack.dependsOn.every((dep) => resolvedIds.has(dep)))
      .sort((a, b) => a.loadOrder - b.loadOrder || a.packId.localeCompare(b.packId));

    if (ready.length === 0) {
      // Remaining packs have circular dependencies
      for (const stuck of Array.from(remaining.values()).sort((a, b) => a.packId.localeCompare(b.packId))) {
        issues.push({
          severity: 'error',
          packId: stuck.packId,
          code: 'CIRCULAR_DEPENDENCY',
          message: `Pack "${stuck.packId}" has a circular or unresolvable dependency chain.`,
        });
        disabledPackIds.push(stuck.packId);
      }
      break;
    }

    const next = ready[0];
    ordered.push(next);
    resolvedIds.add(next.packId);
    remaining.delete(next.packId);
  }

  const activePackIds: string[] = ['core'];

  for (const pack of ordered) {
    // Check conflicts before applying this pack atomically
    const packConflicts: PackValidationIssue[] = [];
    if (!pack.overrides) {
      for (const m of pack.materials) {
        if (base.materials[m.id]) {
          packConflicts.push({
            severity: 'error',
            packId: pack.packId,
            domain: 'materials',
            itemId: m.id,
            code: 'ID_CONFLICT',
            message: `Material "${m.id}" conflicts with existing definition from "${base.materials[m.id].packId}".`,
          });
        }
      }
      for (const r of pack.recipes) {
        if (base.recipes[r.id]) {
          packConflicts.push({
            severity: 'error',
            packId: pack.packId,
            domain: 'recipes',
            itemId: r.id,
            code: 'ID_CONFLICT',
            message: `Recipe "${r.id}" conflicts with existing definition from "${base.recipes[r.id].packId}".`,
          });
        }
      }
      for (const s of pack.structures) {
        if (base.structures[s.id]) {
          packConflicts.push({
            severity: 'error',
            packId: pack.packId,
            domain: 'structures',
            itemId: s.id,
            code: 'ID_CONFLICT',
            message: `Structure "${s.id}" conflicts with existing definition from "${base.structures[s.id].packId}".`,
          });
        }
      }
      for (const st of pack.stories) {
        if (base.stories[st.id]) {
          packConflicts.push({
            severity: 'error',
            packId: pack.packId,
            domain: 'stories',
            itemId: st.id,
            code: 'ID_CONFLICT',
            message: `Story "${st.id}" conflicts with existing definition from "${base.stories[st.id].packId}".`,
          });
        }
      }
    }

    if (packConflicts.length > 0) {
      issues.push(...packConflicts);
      disabledPackIds.push(pack.packId);
      continue;
    }

    // Apply atomically
    for (const m of pack.materials) {
      if (base.materials[m.id]) {
        issues.push({
          severity: 'warn',
          packId: pack.packId,
          domain: 'materials',
          itemId: m.id,
          code: 'OVERRIDE_APPLIED',
          message: `Pack "${pack.packId}" overrode material "${m.id}".`,
        });
      }
      base.materials[m.id] = m;
    }
    for (const r of pack.recipes) {
      if (base.recipes[r.id]) {
        issues.push({
          severity: 'warn',
          packId: pack.packId,
          domain: 'recipes',
          itemId: r.id,
          code: 'OVERRIDE_APPLIED',
          message: `Pack "${pack.packId}" overrode recipe "${r.id}".`,
        });
      }
      base.recipes[r.id] = r;
    }
    for (const s of pack.structures) {
      if (base.structures[s.id]) {
        issues.push({
          severity: 'warn',
          packId: pack.packId,
          domain: 'structures',
          itemId: s.id,
          code: 'OVERRIDE_APPLIED',
          message: `Pack "${pack.packId}" overrode structure "${s.id}".`,
        });
      }
      base.structures[s.id] = s;
    }
    for (const st of pack.stories) {
      if (base.stories[st.id]) {
        issues.push({
          severity: 'warn',
          packId: pack.packId,
          domain: 'stories',
          itemId: st.id,
          code: 'OVERRIDE_APPLIED',
          message: `Pack "${pack.packId}" overrode story "${st.id}".`,
        });
      }
      base.stories[st.id] = st;
    }
    activePackIds.push(pack.packId);
  }

  const snapshot: ContentRegistrySnapshot = {
    coreSchemaVersion: CURRENT_CONTENT_SCHEMA_VERSION,
    loadOrder: [...activePackIds],
    activePackIds,
    disabledPackIds: Array.from(new Set(disabledPackIds)),
    materials: base.materials,
    recipes: base.recipes,
    structures: base.structures,
    stories: base.stories,
    issues,
    migratedCount,
    forwardCompatCount,
  };

  if (previousHealthy && !previousHealthy.issues.some((i) => i.severity === 'error')) {
    mod.contentRegistry.lastHealthySnapshot = previousHealthy;
  }
  mod.contentRegistry.activeSnapshot = snapshot;
  if (!snapshot.issues.some((i) => i.severity === 'error')) {
    mod.contentRegistry.lastHealthySnapshot = snapshot;
  }

  return snapshot;
}

export function recoverContentRegistry(state: GameState): ContentRegistrySnapshot {
  const mod = ensureUxAndContent18(state);
  if (mod.contentRegistry.lastHealthySnapshot) {
    mod.contentRegistry.activeSnapshot = mod.contentRegistry.lastHealthySnapshot;
    return mod.contentRegistry.activeSnapshot;
  }
  return validateAndLoadContentPacks(state, []);
}

// ============================================================================
// RF-273 Implementation: Mine-Shoring / Underground Protection Selector
// ============================================================================

export const MINE_PROTECTION_PROFILES: Record<MineProtectionProfileId, MineProtectionProfile> = {
  none: {
    id: 'none',
    name: 'No Underground Protection',
    description: 'Standard surface tools with no shoring or reinforced mining suit.',
    cost: {},
    clothCost: 0,
    miningSpeedMult: 1.0,
    miningYieldMult: 1.0,
    caveInRiskReduction: 0,
    miningDamageReduction: 0,
    offRoleDamageReduction: 0,
    stacksWithBodyArmor: false,
    recommendedBiomes: ['temperate', 'desert', 'tundra'],
    minDepth: 'surface',
  },
  timber_shoring: {
    id: 'timber_shoring',
    name: 'Timber Shoring Props',
    description: 'Braces shallow shafts with real timber beams for safer ore extraction.',
    cost: { wood: 14 },
    clothCost: 0,
    miningSpeedMult: 1.12,
    miningYieldMult: 1.1,
    caveInRiskReduction: 0.45,
    miningDamageReduction: 0.15,
    offRoleDamageReduction: 0.04,
    stacksWithBodyArmor: false,
    recommendedBiomes: ['temperate'],
    minDepth: 'shallow',
  },
  miners_armor: {
    id: 'miners_armor',
    name: "Miner's Armor",
    description: 'Reinforced mining harness (5 cloth): +18% mining speed, -25% damage while mining, -10% off-role. Never stacks with body armor.',
    cost: {},
    clothCost: 5,
    miningSpeedMult: 1.18,
    miningYieldMult: 1.08,
    caveInRiskReduction: 0.35,
    miningDamageReduction: 0.25,
    offRoleDamageReduction: 0.1,
    stacksWithBodyArmor: false,
    recommendedBiomes: ['temperate', 'desert', 'tundra'],
    minDepth: 'shallow',
  },
  reinforced_arch: {
    id: 'reinforced_arch',
    name: 'Stone & Steel Arch Shoring',
    description: 'Masonry ribs and steel plates built for loose desert rock and deep seams.',
    cost: { stone: 12, steel: 10 },
    clothCost: 0,
    miningSpeedMult: 1.15,
    miningYieldMult: 1.2,
    caveInRiskReduction: 0.7,
    miningDamageReduction: 0.22,
    offRoleDamageReduction: 0.06,
    stacksWithBodyArmor: false,
    recommendedBiomes: ['desert', 'temperate'],
    minDepth: 'deep',
  },
  deep_bolting: {
    id: 'deep_bolting',
    name: 'Frost-Rated Deep Rock Bolting',
    description: 'Anchored steel rock bolts and timber lagging rated for frost-shatter tundra veins.',
    cost: { steel: 18, wood: 10 },
    clothCost: 0,
    miningSpeedMult: 1.22,
    miningYieldMult: 1.28,
    caveInRiskReduction: 0.85,
    miningDamageReduction: 0.28,
    offRoleDamageReduction: 0.08,
    stacksWithBodyArmor: false,
    recommendedBiomes: ['tundra', 'desert'],
    minDepth: 'abyssal',
  },
};

const DEPTH_BASE_RISK: Record<MineDepthBand, number> = {
  surface: 0.04,
  shallow: 0.14,
  deep: 0.28,
  abyssal: 0.44,
};

const BIOME_RISK_MODIFIER: Record<BiomeType, { mult: number; note: string }> = {
  temperate: { mult: 1.0, note: 'Wet temperate shale benefits from timber props and miner armor.' },
  desert: { mult: 1.22, note: 'Loose desert sandstone increases collapse risk; stone/steel arches recommended.' },
  tundra: { mult: 1.3, note: 'Frost-shatter tundra rock increases fracture risk; deep bolting recommended.' },
};

export function selectMineProtection(
  state: GameState,
  pawnId: string,
  profileId: MineProtectionProfileId,
  depth: MineDepthBand = 'shallow'
): { ok: boolean; record?: ActiveMineProtectionRecord; reason?: string } {
  const mod = ensureUxAndContent18(state);
  const pawn = state.pawns.find((p) => p.id === pawnId && p.faction === 'colony' && !p.dead);
  if (!pawn) {
    return { ok: false, reason: `Active colonist "${pawnId}" not found.` };
  }

  const profile = MINE_PROTECTION_PROFILES[profileId];
  if (!profile) {
    return { ok: false, reason: `Unknown mine protection profile "${String(profileId)}".` };
  }

  if (profileId === 'none') {
    delete mod.mineProtection[pawnId];
    return {
      ok: true,
      record: {
        pawnId,
        profileId: 'none',
        depth,
        equippedDay: state.day,
        paidCost: {},
        paidCloth: 0,
      },
    };
  }

  // Atomic affordability verification BEFORE any debit
  for (const [res, amt] of Object.entries(profile.cost)) {
    const needed = amt ?? 0;
    if (needed > 0 && (state.resources[res as ResourceType] ?? 0) < needed) {
      return {
        ok: false,
        reason: `Insufficient ${res}: requires ${needed}, available ${Math.floor(state.resources[res as ResourceType] ?? 0)}.`,
      };
    }
  }
  if (profile.clothCost > 0) {
    const availableCloth = clothStock(state).cloth;
    if (availableCloth < profile.clothCost) {
      return {
        ok: false,
        reason: `Insufficient cloth: requires ${profile.clothCost}, available ${availableCloth}.`,
      };
    }
  }

  // Debit real materials atomically
  const paidCost: Partial<Record<ResourceType, number>> = {};
  for (const [res, amt] of Object.entries(profile.cost)) {
    const needed = amt ?? 0;
    if (needed > 0) {
      state.resources[res as ResourceType] -= needed;
      paidCost[res as ResourceType] = needed;
    }
  }
  if (profile.clothCost > 0) {
    state.wardrobe ??= { version: 1, fiber: 0, cloth: 0, serial: 0, shelf: [] };
    state.wardrobe.cloth -= profile.clothCost;
  }

  const record: ActiveMineProtectionRecord = {
    pawnId,
    profileId,
    depth,
    equippedDay: state.day,
    paidCost,
    paidCloth: profile.clothCost,
  };
  mod.mineProtection[pawnId] = record;
  return { ok: true, record };
}

export function evaluateMineProtectionEffect(
  state: GameState,
  pawn: Pawn,
  context: { isMining?: boolean; depth?: MineDepthBand } = {}
): MineProtectionEvaluation {
  const mod = ensureUxAndContent18(state);
  const record = mod.mineProtection[pawn.id];
  const profile = record ? MINE_PROTECTION_PROFILES[record.profileId] : MINE_PROTECTION_PROFILES.none;
  const isMining = context.isMining ?? pawn.job.type === 'mine';
  const depth = context.depth ?? record?.depth ?? 'shallow';

  const biomeMod = BIOME_RISK_MODIFIER[state.biome] ?? BIOME_RISK_MODIFIER.temperate;
  const baseCaveInRisk = clamp(Number((DEPTH_BASE_RISK[depth] * biomeMod.mult).toFixed(3)), 0, 0.95);
  const biomeMatchBonus = profile.id !== 'none' && profile.recommendedBiomes.includes(state.biome) ? 0.05 : 0;
  const effectiveReduction = clamp(profile.caveInRiskReduction + biomeMatchBonus, 0, 0.92);
  const effectiveCaveInRisk = Number((baseCaveInRisk * (1 - effectiveReduction)).toFixed(3));

  const roleProtection = isMining ? profile.miningDamageReduction : profile.offRoleDamageReduction;
  // Strict non-stacking with Composite Vest (0.35): take MAX, never SUM
  const bodyArmorReduction = pawn.hasArmor ? 0.35 : 0;
  const effectiveDamageReduction = Math.max(bodyArmorReduction, roleProtection);

  return {
    pawnId: pawn.id,
    profileId: profile.id,
    biome: state.biome,
    depth,
    isMining,
    miningSpeedMult: isMining ? profile.miningSpeedMult : 1.0,
    miningYieldMult: isMining ? profile.miningYieldMult : 1.0,
    baseCaveInRisk,
    effectiveCaveInRisk,
    effectiveDamageReduction: Number(effectiveDamageReduction.toFixed(3)),
    bodyArmorActive: pawn.hasArmor,
    stackedWithBodyArmor: false,
    biomeNote: biomeMod.note,
  };
}

// ============================================================================
// RF-275 Implementation: Scalable Population Group Summaries
// ============================================================================

function districtForPoint(state: GameState, x: number, y: number): { id: string; label: string } {
  const cx = state.width / 2;
  const cy = state.height / 2;
  const dx = x - cx;
  const dy = y - cy;
  if (Math.hypot(dx, dy) <= Math.min(state.width, state.height) * 0.22) {
    return { id: 'core', label: 'Camp Core' };
  }
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx < 0 ? { id: 'west', label: 'West Quarter' } : { id: 'east', label: 'East Quarter' };
  }
  return dy < 0 ? { id: 'north', label: 'North Ridge' } : { id: 'south', label: 'South Flats' };
}

function collectSettlerIssues(pawn: Pawn): { issues: string[]; urgency: number } {
  const issues: string[] = [];
  let urgency = 0;
  if (pawn.downed) {
    issues.push('Downed');
    urgency += 50;
  }
  if (pawn.bleeding > 0) {
    issues.push('Bleeding');
    urgency += 40;
  }
  if (pawn.hp < pawn.maxHp * 0.75) {
    issues.push(`Wounded (${Math.ceil(pawn.hp)}/${pawn.maxHp} HP)`);
    urgency += 20;
  }
  if (pawn.illness) {
    issues.push(`Illness (${pawn.illness.name})`);
    urgency += 18;
  }
  if (pawn.food <= 28) {
    issues.push(`Hungry (${Math.round(pawn.food)}%)`);
    urgency += 25;
  }
  if (pawn.rest <= 25) {
    issues.push(`Exhausted (${Math.round(pawn.rest)}%)`);
    urgency += 18;
  }
  if (pawn.mood <= 35) {
    issues.push(`Low mood (${Math.round(pawn.mood)}%)`);
    urgency += 22;
  }
  return { issues, urgency };
}

const ROLE_GROUP_LABELS: Record<RoleType, string> = {
  builder: 'Builders',
  miner: 'Miners',
  grower: 'Growers',
  cook: 'Kitchen Crew',
  doctor: 'Medics',
  hauler: 'Haulers & Logistics',
  researcher: 'Researchers',
};

export function buildPopulationGroupSummary(state: GameState): PopulationGroupSummary {
  const allCrew = activeColonyPawns(state);
  const atCamp = presentColonyPawns(state);
  const totalPopulation = allCrew.length;
  const scaleTier: PopulationScaleTier =
    totalPopulation >= 16 ? 'large_colony' : totalPopulation >= 6 ? 'growing_settlement' : 'small_camp';

  const strugglingSettlers: StrugglingSettlerSummary[] = [];
  const roleBuckets = new Map<RoleType, Pawn[]>();
  const districtPawns = new Map<string, { label: string; pawns: Pawn[] }>();

  for (const p of allCrew) {
    const role = primaryRoleOf(p);
    const bucket = roleBuckets.get(role) ?? [];
    bucket.push(p);
    roleBuckets.set(role, bucket);

    const dist = districtForPoint(state, p.x, p.y);
    const dEntry = districtPawns.get(dist.id) ?? { label: dist.label, pawns: [] };
    dEntry.pawns.push(p);
    districtPawns.set(dist.id, dEntry);

    const { issues, urgency } = collectSettlerIssues(p);
    if (issues.length > 0) {
      strugglingSettlers.push({
        pawnId: p.id,
        name: p.name,
        primaryRole: role,
        districtId: dist.id,
        mood: Math.round(p.mood),
        food: Math.round(p.food),
        rest: Math.round(p.rest),
        hpPct: Math.round((p.hp / Math.max(1, p.maxHp)) * 100),
        issues,
        urgencyScore: urgency,
        focusX: p.x,
        focusY: p.y,
      });
    }
  }

  strugglingSettlers.sort((a, b) => b.urgencyScore - a.urgencyScore || a.name.localeCompare(b.name));
  const strugglingSet = new Set(strugglingSettlers.map((s) => s.pawnId));

  const groups: PopulationGroup[] = [];
  if (strugglingSettlers.length > 0) {
    const strPawns = allCrew.filter((p) => strugglingSet.has(p.id));
    groups.push({
      groupId: 'struggling',
      label: 'Struggling Settlers',
      kind: 'struggling',
      memberIds: strugglingSettlers.map((s) => s.pawnId),
      memberNames: strugglingSettlers.map((s) => s.name),
      count: strugglingSettlers.length,
      avgMood: Math.round(strPawns.reduce((s, p) => s + p.mood, 0) / Math.max(1, strPawns.length)),
      avgFood: Math.round(strPawns.reduce((s, p) => s + p.food, 0) / Math.max(1, strPawns.length)),
      avgRest: Math.round(strPawns.reduce((s, p) => s + p.rest, 0) / Math.max(1, strPawns.length)),
      strugglingIds: strugglingSettlers.map((s) => s.pawnId),
      bottleneck: strugglingSettlers[0].issues[0] ?? 'Immediate care required',
      drillDownAction: 'Open to inspect and focus each struggling colonist.',
    });
  }

  for (const [role, members] of Array.from(roleBuckets.entries()).sort(
    (a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])
  )) {
    const avgMood = Math.round(members.reduce((s, p) => s + p.mood, 0) / members.length);
    const avgFood = Math.round(members.reduce((s, p) => s + p.food, 0) / members.length);
    const avgRest = Math.round(members.reduce((s, p) => s + p.rest, 0) / members.length);
    const groupStruggling = members.filter((p) => strugglingSet.has(p.id)).map((p) => p.id);
    let bottleneck: string | null = null;
    if (avgFood < 40) bottleneck = 'Food supply running low for this group';
    else if (avgRest < 40) bottleneck = 'Insufficient beds or rest rotation';
    else if (avgMood < 45) bottleneck = 'Morale drop needs shelter/recreation relief';
    else if (members.every((p) => p.job.type === 'idle')) bottleneck = 'All members idle — no active tasks';

    groups.push({
      groupId: `role:${role}`,
      label: ROLE_GROUP_LABELS[role],
      kind: 'role',
      memberIds: members.map((p) => p.id),
      memberNames: members.map((p) => p.name),
      count: members.length,
      avgMood,
      avgFood,
      avgRest,
      strugglingIds: groupStruggling,
      bottleneck,
      drillDownAction: `Inspect ${members.length} ${ROLE_GROUP_LABELS[role].toLowerCase()}.`,
    });
  }

  // Service coverage calculations across camp & per district
  const idx = getColonyIndex(state);
  const bedTiles = [...(idx.structureTiles.bed ?? []), ...(idx.structureTiles.med_bed ?? [])];
  const medBedTiles = idx.structureTiles.med_bed ?? [];
  const foodTiles = [...(idx.structureTiles.stove ?? []), ...(idx.structureTiles.campfire ?? [])];
  const recTiles = [...(idx.structureTiles.horseshoe_pin ?? []), ...(idx.structureTiles.table ?? [])];
  const thermalTiles = [
    ...(idx.structureTiles.heater ?? []),
    ...(idx.structureTiles.cooler ?? []),
    ...(idx.structureTiles.campfire ?? []),
  ];
  const armedCount = allCrew.filter((p) => p.weapon !== 'fists').length;

  const districts: DistrictServiceComparison[] = [];
  for (const [dId, entry] of Array.from(districtPawns.entries()).sort(
    (a, b) => b[1].pawns.length - a[1].pawns.length || a[0].localeCompare(b[0])
  )) {
    const inDist = (tiles: Array<{ x: number; y: number }>) =>
      tiles.filter((t) => districtForPoint(state, t.x + 0.5, t.y + 0.5).id === dId).length;
    const bedsInDistrict = inDist(bedTiles);
    const foodStationsInDistrict = inDist(foodTiles);
    const medicalBedsInDistrict = inDist(medBedTiles);
    const heatOrCoolInDistrict = inDist(thermalTiles);
    const missingServices: string[] = [];
    if (bedsInDistrict < entry.pawns.length) missingServices.push('beds');
    if (foodStationsInDistrict === 0 && entry.pawns.length >= 4) missingServices.push('kitchen');
    if (heatOrCoolInDistrict === 0 && (state.biome === 'tundra' || state.biome === 'desert')) {
      missingServices.push('climate_control');
    }
    districts.push({
      districtId: dId,
      label: entry.label,
      population: entry.pawns.length,
      avgMood: Math.round(entry.pawns.reduce((s, p) => s + p.mood, 0) / entry.pawns.length),
      bedsInDistrict,
      foodStationsInDistrict,
      medicalBedsInDistrict,
      heatOrCoolInDistrict,
      missingServices,
    });
  }

  const allRoleGroupIds = groups.filter((g) => g.kind === 'role').map((g) => g.groupId);
  const serviceGaps: ServiceCoverageGap[] = [];

  const pushGap = (
    service: ServiceCoverageGap['service'],
    needed: number,
    available: number,
    recommendation: string
  ) => {
    const deficit = Math.max(0, needed - available);
    const severity: ServiceCoverageGap['severity'] =
      deficit === 0 ? 'ok' : available === 0 || deficit >= Math.ceil(needed * 0.5) ? 'critical' : 'warn';
    serviceGaps.push({
      service,
      needed,
      available,
      deficit,
      affectedGroupIds: deficit > 0 ? allRoleGroupIds : [],
      severity,
      recommendation,
    });
  };

  pushGap('beds', totalPopulation, bedTiles.length, 'Build enclosed beds to match population.');
  pushGap(
    'meals',
    Math.max(3, totalPopulation * 2),
    Math.floor(state.resources.meal),
    'Expand farms and cook extra meals to maintain a 2-day buffer.'
  );
  pushGap(
    'medical',
    Math.max(1, Math.ceil(totalPopulation / 5)),
    medBedTiles.length + Math.min(1, Math.floor(state.resources.medicine / 3)),
    'Add Med Beds and keep medicine stocked for triage.'
  );
  pushGap(
    'recreation',
    Math.max(1, Math.ceil(totalPopulation / 6)),
    recTiles.length,
    'Place dining tables and horseshoe pins for camp morale.'
  );
  pushGap(
    'thermal',
    state.biome === 'temperate' ? 1 : Math.max(1, Math.ceil(totalPopulation / 6)),
    thermalTiles.length,
    state.biome === 'desert' ? 'Build coolers for heat waves.' : 'Build heaters or campfires for cold nights.'
  );
  pushGap(
    'defense',
    Math.max(1, Math.ceil(totalPopulation * 0.6)),
    armedCount,
    'Craft rifles or bows so defenders can repel raids.'
  );

  const bottlenecks: string[] = [];
  for (const gap of serviceGaps) {
    if (gap.deficit > 0) {
      bottlenecks.push(`${gap.service}: short by ${gap.deficit} (${gap.available}/${gap.needed}) — ${gap.recommendation}`);
    }
  }
  if (strugglingSettlers.length > 0) {
    bottlenecks.unshift(
      `${strugglingSettlers.length} struggling settler(s): ${strugglingSettlers
        .slice(0, 3)
        .map((s) => `${s.name} (${s.issues[0]})`)
        .join(', ')}`
    );
  }

  return {
    scaleTier,
    totalPopulation,
    atCampCount: atCamp.length,
    awayCount: Math.max(0, totalPopulation - atCamp.length),
    groups,
    districts,
    strugglingSettlers,
    bottlenecks,
    serviceGaps,
  };
}

export function drillDownPopulationGroup(
  state: GameState,
  summary: PopulationGroupSummary,
  groupId: string
): PopulationDrillDownResult {
  const group = summary.groups.find((g) => g.groupId === groupId) ?? null;
  if (!group) {
    return { group: null, members: [], relatedServiceGaps: [] };
  }
  const memberSet = new Set(group.memberIds);
  const members = activeColonyPawns(state)
    .filter((p) => memberSet.has(p.id))
    .map((p) => {
      const { issues } = collectSettlerIssues(p);
      return {
        pawnId: p.id,
        name: p.name,
        primaryRole: primaryRoleOf(p),
        mood: Math.round(p.mood),
        food: Math.round(p.food),
        rest: Math.round(p.rest),
        hpPct: Math.round((p.hp / Math.max(1, p.maxHp)) * 100),
        issues,
        focusX: p.x,
        focusY: p.y,
      };
    });
  const relatedServiceGaps = summary.serviceGaps.filter(
    (g) => g.deficit > 0 && (group.kind === 'struggling' || g.affectedGroupIds.includes(group.groupId))
  );
  return { group, members, relatedServiceGaps };
}

// ============================================================================
// RF-296 Implementation: Craft/Build Requirement Explainer
// ============================================================================

const MATERIAL_SOURCE_HINTS: Record<string, string> = {
  wood: 'Chop nearby trees or deconstruct unused timber walls.',
  steel: 'Mine steel ore veins or trade silver with visiting caravans.',
  stone: 'Mine rock formations around the camp perimeter.',
  raw_food: 'Harvest rice/crops, gather wild berries, or hunt wildlife.',
  meal: 'Cook raw food at a campfire or stove.',
  medicine: 'Craft at an herb bench or buy from a guild trader.',
  silver: 'Sell surplus goods to traders or complete frontier quests.',
  cloth: 'Weave 2 plant fiber into 1 cloth at a loom or sewing table.',
  fiber: 'Harvest mature rice crops to collect straw fiber.',
};

function readAutomationSnapshot(state: GameState): OrderAutomationSnapshot {
  const kitchenOrder = state.kitchen?.order;
  return {
    kitchenAuto: !kitchenOrder || kitchenOrder.menu === 'auto',
    kitchenPaused: Boolean(kitchenOrder?.paused),
    handsFree: handsFreeActive(state),
    autopilotEnabled: Boolean(state.autopilot?.enabled),
    autoRebuild: Boolean(state.autoRebuild),
    gearLockedCount: activeColonyPawns(state).filter((p) => p.gearLocked).length,
  };
}

function buildRequirementDetail(
  state: GameState,
  resource: string,
  required: number,
  available: number
): MaterialRequirementDetail {
  const missing = Math.max(0, required - available);
  const substitutes: MaterialSubstituteOption[] = [];

  if (resource === 'wood') {
    const stoneAvail = Math.floor(state.resources.stone ?? 0);
    substitutes.push({
      resource: 'stone',
      ratio: 1,
      available: stoneAvail,
      neededIfUsed: missing,
      canCoverMissing: missing > 0 && stoneAvail >= missing,
      note: 'Stone walls/floors can substitute for timber structures.',
    });
  } else if (resource === 'stone') {
    const woodAvail = Math.floor(state.resources.wood ?? 0);
    substitutes.push({
      resource: 'wood',
      ratio: 1,
      available: woodAvail,
      neededIfUsed: missing,
      canCoverMissing: missing > 0 && woodAvail >= missing,
      note: 'Timber walls/floors can substitute for stone temporarily.',
    });
  } else if (resource === 'cloth') {
    const fiberAvail = clothStock(state).fiber;
    const neededFiber = missing * 2;
    substitutes.push({
      resource: 'fiber',
      ratio: 2,
      available: fiberAvail,
      neededIfUsed: neededFiber,
      canCoverMissing: missing > 0 && fiberAvail >= neededFiber,
      note: 'Weave 2 fiber → 1 cloth at the loom.',
    });
  } else if (ingredients.includes(resource as (typeof ingredients)[number])) {
    const rawAvail = Math.floor(state.resources.raw_food ?? 0);
    substitutes.push({
      resource: 'raw_food',
      ratio: 1,
      available: rawAvail,
      neededIfUsed: missing,
      canCoverMissing: missing > 0 && rawAvail >= missing,
      note: 'Any raw food can cook an Everyday Meal instead.',
    });
  }

  return {
    resource,
    required,
    available,
    missing,
    satisfied: missing === 0,
    sourceHint: MATERIAL_SOURCE_HINTS[resource] ?? `Gather ${resource} from camp supply.`,
    substitutes,
  };
}

export function explainCraftOrBuildOrder(
  state: GameState,
  order: { kind: OrderKind; targetId: string; actorId?: string }
): OrderRequirementExplanation {
  const automationState = readAutomationSnapshot(state);
  const actor = order.actorId ? state.pawns.find((p) => p.id === order.actorId) : undefined;
  const requirements: MaterialRequirementDetail[] = [];

  if (order.kind === 'build') {
    const def = STRUCTURES[order.targetId as StructureType];
    if (!def) {
      return {
        orderKind: 'build',
        targetId: order.targetId,
        label: order.targetId,
        valid: false,
        canExecuteNow: false,
        canExecuteWithSubstitutes: false,
        requirements: [],
        missingSummary: `Unknown structure "${order.targetId}".`,
        estimatedDurationSeconds: 0,
        expectedOutput: 'None',
        automationPreserved: true,
        automationState,
      };
    }
    for (const [res, amt] of Object.entries(def.cost)) {
      if (!amt || amt <= 0) continue;
      requirements.push(
        buildRequirementDetail(state, res, amt, Math.floor(state.resources[res as ResourceType] ?? 0))
      );
    }
    const skillMult = actor ? 1 + actor.skills.construction * 0.08 : 1;
    const duration = Number((def.work / skillMult).toFixed(1));
    const missingReqs = requirements.filter((r) => !r.satisfied);
    const canSub = missingReqs.every((r) => r.substitutes.some((s) => s.canCoverMissing));
    return {
      orderKind: 'build',
      targetId: def.id,
      label: def.name,
      valid: true,
      canExecuteNow: missingReqs.length === 0,
      canExecuteWithSubstitutes: missingReqs.length === 0 || canSub,
      requirements,
      missingSummary:
        missingReqs.length === 0
          ? 'All materials ready.'
          : `Missing: ${missingReqs.map((r) => `${r.missing} ${r.resource}`).join(', ')}.`,
      estimatedDurationSeconds: duration,
      expectedOutput: `1× ${def.name} (${def.maxHp} HP)`,
      automationPreserved: true,
      automationState,
    };
  }

  if (order.kind === 'cook') {
    const def = recipes[order.targetId as Dish];
    if (!def) {
      return {
        orderKind: 'cook',
        targetId: order.targetId,
        label: order.targetId,
        valid: false,
        canExecuteNow: false,
        canExecuteWithSubstitutes: false,
        requirements: [],
        missingSummary: `Unknown recipe "${order.targetId}".`,
        estimatedDurationSeconds: 0,
        expectedOutput: 'None',
        automationPreserved: true,
        automationState,
      };
    }
    const goods = pantry(state);
    requirements.push(
      buildRequirementDetail(state, 'raw_food', def.raw, Math.floor(state.resources.raw_food ?? 0))
    );
    for (const [ing, amt] of Object.entries(def.use)) {
      if (!amt || amt <= 0) continue;
      requirements.push(
        buildRequirementDetail(state, ing, amt, goods[ing as keyof typeof goods] ?? 0)
      );
    }
    const skillMult = actor ? 1 + actor.skills.cooking * 0.08 : 1;
    const duration = Number((def.work / skillMult).toFixed(1));
    const missingReqs = requirements.filter((r) => !r.satisfied);
    const canSub = missingReqs.every((r) => r.substitutes.some((s) => s.canCoverMissing));
    const bonusText = [
      def.mood ? `+${def.mood} mood` : '',
      def.fullness ? `+${def.fullness} fullness` : '',
      def.comfort ? `+${def.comfort} comfort` : '',
    ]
      .filter(Boolean)
      .join(', ');
    return {
      orderKind: 'cook',
      targetId: order.targetId,
      label: def.name,
      valid: true,
      canExecuteNow: missingReqs.length === 0,
      canExecuteWithSubstitutes: missingReqs.length === 0 || canSub,
      requirements,
      missingSummary:
        missingReqs.length === 0
          ? 'All ingredients ready.'
          : `Missing: ${missingReqs.map((r) => `${r.missing} ${r.resource}`).join(', ')}.`,
      estimatedDurationSeconds: duration,
      expectedOutput: `1× ${def.name}${bonusText ? ` (${bonusText})` : ''}`,
      automationPreserved: true,
      automationState,
    };
  }

  if (order.kind === 'craft_weapon') {
    const def = WEAPONS[order.targetId as WeaponType];
    if (!def || !def.craftCost) {
      return {
        orderKind: 'craft_weapon',
        targetId: order.targetId,
        label: def?.name ?? order.targetId,
        valid: false,
        canExecuteNow: false,
        canExecuteWithSubstitutes: false,
        requirements: [],
        missingSummary: def ? `${def.name} cannot be crafted.` : `Unknown weapon "${order.targetId}".`,
        estimatedDurationSeconds: 0,
        expectedOutput: 'None',
        automationPreserved: true,
        automationState,
      };
    }
    for (const [res, amt] of Object.entries(def.craftCost)) {
      if (!amt || amt <= 0) continue;
      requirements.push(
        buildRequirementDetail(state, res, amt, Math.floor(state.resources[res as ResourceType] ?? 0))
      );
    }
    const baseWork = 8 + Object.values(def.craftCost).reduce((s, n) => s + (n ?? 0) * 0.25, 0);
    const skillMult = actor ? 1 + actor.skills.construction * 0.06 : 1;
    const duration = Number((baseWork / skillMult).toFixed(1));
    const missingReqs = requirements.filter((r) => !r.satisfied);
    const canSub = missingReqs.every((r) => r.substitutes.some((s) => s.canCoverMissing));
    return {
      orderKind: 'craft_weapon',
      targetId: def.id,
      label: def.name,
      valid: true,
      canExecuteNow: missingReqs.length === 0,
      canExecuteWithSubstitutes: missingReqs.length === 0 || canSub,
      requirements,
      missingSummary:
        missingReqs.length === 0
          ? 'All weapon materials ready.'
          : `Missing: ${missingReqs.map((r) => `${r.missing} ${r.resource}`).join(', ')}.`,
      estimatedDurationSeconds: duration,
      expectedOutput: `1× ${def.name} (${def.damage} dmg, range ${def.range})`,
      automationPreserved: true,
      automationState,
    };
  }

  // Tailor order
  const pat = patterns[order.targetId as Pattern];
  if (!pat) {
    return {
      orderKind: 'tailor',
      targetId: order.targetId,
      label: order.targetId,
      valid: false,
      canExecuteNow: false,
      canExecuteWithSubstitutes: false,
      requirements: [],
      missingSummary: `Unknown tailoring pattern "${order.targetId}".`,
      estimatedDurationSeconds: 0,
      expectedOutput: 'None',
      automationPreserved: true,
      automationState,
    };
  }
  const wardrobe = clothStock(state);
  if (order.targetId === 'weave') {
    requirements.push(buildRequirementDetail(state, 'fiber', 2, wardrobe.fiber));
  } else if (pat.cloth > 0) {
    requirements.push(buildRequirementDetail(state, 'cloth', pat.cloth, wardrobe.cloth));
  }
  const missingReqs = requirements.filter((r) => !r.satisfied);
  const canSub = missingReqs.every((r) => r.substitutes.some((s) => s.canCoverMissing));
  return {
    orderKind: 'tailor',
    targetId: order.targetId,
    label: pat.name,
    valid: true,
    canExecuteNow: missingReqs.length === 0,
    canExecuteWithSubstitutes: missingReqs.length === 0 || canSub,
    requirements,
    missingSummary:
      missingReqs.length === 0
        ? 'All tailoring materials ready.'
        : `Missing: ${missingReqs.map((r) => `${r.missing} ${r.resource}`).join(', ')}.`,
    estimatedDurationSeconds: Number(pat.work.toFixed(1)),
    expectedOutput: `${pat.name} (${pat.benefit})`,
    automationPreserved: true,
    automationState,
  };
}

export function toggleOrderAutomation(
  state: GameState,
  update: Partial<{ kitchenAuto: boolean; kitchenPaused: boolean; autoRebuild: boolean }>
): OrderAutomationSnapshot {
  if (typeof update.autoRebuild === 'boolean') {
    state.autoRebuild = update.autoRebuild;
  }
  if (typeof update.kitchenAuto === 'boolean' || typeof update.kitchenPaused === 'boolean') {
    state.kitchen ??= {
      version: 1,
      goods: {
        rice: 0,
        berries: 0,
        meat: 0,
        beans: 0,
        potato: 0,
        maize: 0,
        wheat: 0,
        barley: 0,
        tomato: 0,
        squash: 0,
        sweetpotato: 0,
      },
      raw: Math.floor(state.resources.raw_food),
      meals: Math.floor(state.resources.meal),
    };
    const prev = state.kitchen.order ?? { menu: 'auto', target: mealTarget(state), paused: false };
    state.kitchen.order = {
      menu: update.kitchenAuto === true ? 'auto' : update.kitchenAuto === false && prev.menu === 'auto' ? 'standard' : prev.menu,
      target: prev.target,
      paused: typeof update.kitchenPaused === 'boolean' ? update.kitchenPaused : prev.paused,
    };
  }
  return readAutomationSnapshot(state);
}

// ============================================================================
// RF-314 Implementation: Real-Event Chronicle Compiler & Clean-Camera Capture
// ============================================================================

export function setCleanCameraMode(
  state: GameState,
  opts: { hideHudForCapture: boolean; captureMode?: 'off' | 'photo' | 'before_after'; showEmotionTags?: boolean }
): CleanCameraCaptureState {
  const mod = ensureUxAndContent18(state);
  mod.capture.hideHudForCapture = Boolean(opts.hideHudForCapture);
  mod.capture.captureMode = opts.hideHudForCapture
    ? opts.captureMode && opts.captureMode !== 'off'
      ? opts.captureMode
      : 'photo'
    : 'off';
  if (typeof opts.showEmotionTags === 'boolean') {
    mod.capture.showEmotionTags = opts.showEmotionTags;
  }
  mod.capture.lastToggledAt = state.gameTime;
  return { ...mod.capture, snapshots: [...mod.capture.snapshots] };
}

export function recordCaptureSnapshot(state: GameState, label: string): CaptureSnapshot {
  const mod = ensureUxAndContent18(state);
  const crew = activeColonyPawns(state);
  const avgMood = crew.length
    ? Math.round(crew.reduce((sum, p) => sum + p.mood, 0) / crew.length)
    : 0;

  const emotionParts = crew.slice(0, 3).map((p) => {
    const moodWord = p.mood >= 70 ? 'hopeful' : p.mood >= 45 ? 'steady' : 'strained';
    return `${p.name} (${moodWord}, ${Math.round(p.mood)}%)`;
  });

  const snap: CaptureSnapshot = {
    id: `snap-d${state.day}-h${Math.floor(state.hour)}-${mod.capture.snapshots.length + 1}`,
    label: label.trim() || `Day ${state.day} Camp View`,
    day: state.day,
    hour: Math.floor(state.hour),
    structuresBuilt: state.stats.structuresBuilt,
    population: crew.length,
    avgMood,
    topEmotionSummary: emotionParts.length > 0 ? emotionParts.join('; ') : 'No active settlers',
    cameraX: state.lastCameraX ?? state.width / 2,
    cameraY: state.lastCameraY ?? state.height / 2,
    cameraZoom: state.lastCameraZoom ?? 1,
  };
  mod.capture.snapshots.push(snap);
  if (mod.capture.snapshots.length > 20) {
    mod.capture.snapshots.splice(0, mod.capture.snapshots.length - 20);
  }
  return snap;
}

export function compileRealEventChronicle(state: GameState): CompiledChronicle {
  const mod = ensureUxAndContent18(state);
  const byId = new Map<string, CompiledChronicleEntry>();
  const pawnNameMap = new Map(state.pawns.map((p) => [p.id, p.name]));

  // 1. Unified story entries
  for (const story of Object.values(mod.stories)) {
    const id = `story-${story.storyId}`;
    byId.set(id, {
      id,
      day: story.day,
      hour: story.hour,
      title: story.title,
      detail: [story.detail, story.choiceLabel ? `Choice: ${story.choiceLabel}` : '', story.outcomeSummary ? `Outcome: ${story.outcomeSummary}` : '']
        .filter(Boolean)
        .join(' · '),
      severity: story.severity,
      actorIds: [...story.actorIds],
      actorNames: story.actorIds.map((aid) => pawnNameMap.get(aid) ?? aid),
      source: 'story',
      verifiedReal: true,
    });
  }

  // 2. Real eventHistory entries (skip duplicates already superseded by unified story entry)
  for (const ev of state.eventHistory ?? []) {
    if (byId.has(ev.id)) continue;
    const actorIds = ev.actorIds ?? (ev.actorId ? [ev.actorId] : []);
    byId.set(ev.id, {
      id: ev.id,
      day: ev.day,
      hour: ev.hour,
      title: ev.title,
      detail: ev.detail,
      severity: ev.severity,
      actorIds,
      actorNames: actorIds.map((aid) => pawnNameMap.get(aid) ?? aid),
      source: 'eventHistory',
      verifiedReal: true,
    });
  }

  // 3. Real colonist memories (high-signal memories)
  for (const p of state.pawns) {
    if (p.faction !== 'colony') continue;
    for (const m of p.memories ?? []) {
      const id = m.eventId ? `mem-ev-${m.eventId}` : `mem-${p.id}-${m.id}`;
      if (byId.has(id) || (m.eventId && byId.has(m.eventId))) continue;
      byId.set(id, {
        id,
        day: m.day,
        hour: m.hour ?? 12,
        title: `${p.name}: ${m.kind.replace(/_/g, ' ')}`,
        detail: m.summary,
        severity: m.moodDelta < 0 ? 'warn' : m.moodDelta > 0 ? 'good' : 'info',
        actorIds: m.otherId ? [p.id, m.otherId] : [p.id],
        actorNames: m.otherName ? [p.name, m.otherName] : [p.name],
        source: 'memory',
        verifiedReal: true,
      });
    }
  }

  // 4. Real colony memorials
  for (const mem of state.memorials ?? []) {
    const id = `memorial-${mem.id}`;
    if (byId.has(id)) continue;
    byId.set(id, {
      id,
      day: mem.diedDay,
      hour: 12,
      title: `In Memory of ${mem.name}`,
      detail: `${mem.causeOfDeath}. ${mem.epitaph}`,
      severity: 'danger',
      actorIds: [mem.id],
      actorNames: [mem.name],
      source: 'memorial',
      verifiedReal: true,
    });
  }

  const entries = Array.from(byId.values()).sort(
    (a, b) => a.day - b.day || a.hour - b.hour || a.id.localeCompare(b.id)
  );

  return {
    schemaVersion: 1,
    colonyName: state.colonyName,
    biome: state.biome,
    day: state.day,
    population: activeColonyPawns(state).length,
    entries,
    beforeAfterSnapshots: [...mod.capture.snapshots],
    generatedAtGameTime: state.gameTime,
  };
}

export function exportChronicleJson(chronicle: CompiledChronicle): string {
  return JSON.stringify(chronicle, null, 2);
}

export function exportChronicleMarkdown(chronicle: CompiledChronicle): string {
  const lines: string[] = [
    `# ${chronicle.colonyName} — Colony Chronicle`,
    '',
    `- **Biome:** ${chronicle.biome}`,
    `- **Day:** ${chronicle.day}`,
    `- **Population:** ${chronicle.population}`,
    `- **Recorded Real Events:** ${chronicle.entries.length}`,
    '',
    '## Timeline',
  ];

  if (chronicle.entries.length === 0) {
    lines.push('_No colony events recorded yet._');
  } else {
    for (const entry of chronicle.entries) {
      const actors = entry.actorNames.length > 0 ? ` (${entry.actorNames.join(', ')})` : '';
      lines.push(
        `- **Day ${entry.day}, ${String(Math.floor(entry.hour)).padStart(2, '0')}:00** [${entry.severity.toUpperCase()}] **${entry.title}**${actors}: ${entry.detail}`
      );
    }
  }

  if (chronicle.beforeAfterSnapshots.length > 0) {
    lines.push('', '## Clean-Camera Camp Snapshots');
    for (const snap of chronicle.beforeAfterSnapshots) {
      lines.push(
        `- **${snap.label}** (Day ${snap.day}, ${String(snap.hour).padStart(2, '0')}:00): ${snap.population} settlers, ${snap.structuresBuilt} structures, avg mood ${snap.avgMood}% — ${snap.topEmotionSummary}`
      );
    }
  }

  return lines.join('\n');
}

// ============================================================================
// RF-316 Implementation: Progressive-Disclosure HUD Model
// ============================================================================

export function toggleHudMetricDisclosure(state: GameState, metricId: HudMetricId): HudMetricId[] {
  const mod = ensureUxAndContent18(state);
  const existing = mod.hudDisclosure.expandedMetricIds;
  const idx = existing.indexOf(metricId);
  if (idx >= 0) {
    existing.splice(idx, 1);
  } else {
    existing.push(metricId);
  }
  return [...existing];
}

export function buildProgressiveHudModel(state: GameState): ProgressiveHudModel {
  const mod = ensureUxAndContent18(state);
  const expanded = new Set<HudMetricId>(mod.hudDisclosure.expandedMetricIds);
  const crew = activeColonyPawns(state);
  const pop = crew.length;
  const idx = getColonyIndex(state);

  const meals = Math.floor(state.resources.meal);
  const rawFood = Math.floor(state.resources.raw_food);
  const hungryCount = crew.filter((p) => p.food <= 30).length;
  const foodStatus: HudDisclosureMetric['status'] =
    meals === 0 && rawFood < 2 ? 'critical' : hungryCount > 0 || meals < Math.max(2, pop) ? 'warn' : 'good';

  const injuredCount = crew.filter((p) => p.downed || p.bleeding > 0 || p.hp < p.maxHp * 0.85 || p.illness).length;
  const downedCount = crew.filter((p) => p.downed || p.bleeding > 0).length;
  const healthStatus: HudDisclosureMetric['status'] =
    downedCount > 0 ? 'critical' : injuredCount > 0 ? 'warn' : 'good';

  const beds = (idx.structureTiles.bed?.length ?? 0) + (idx.structureTiles.med_bed?.length ?? 0);
  const shelterStatus: HudDisclosureMetric['status'] =
    pop > 0 && beds === 0 ? 'critical' : beds < pop ? 'warn' : 'good';

  const avgMood = pop ? Math.round(crew.reduce((s, p) => s + p.mood, 0) / pop) : 0;
  const lowMoodCount = crew.filter((p) => p.mood <= 35).length;
  const moodStatus: HudDisclosureMetric['status'] =
    avgMood < 35 || lowMoodCount > 0 ? (avgMood < 30 ? 'critical' : 'warn') : 'good';

  const wood = Math.floor(state.resources.wood);
  const woodStatus: HudDisclosureMetric['status'] = wood < 15 ? 'critical' : wood < 40 ? 'warn' : 'good';

  const solarCount = idx.structureTiles.solar_panel?.length ?? 0;
  const batteryCount = idx.structureTiles.battery?.length ?? 0;
  const batteryCharge = Math.round(state.batteryCharge ?? 0);
  const powerStatus: HudDisclosureMetric['status'] =
    solarCount > 0 && batteryCharge < 20 ? 'warn' : 'good';

  const armed = crew.filter((p) => p.weapon !== 'fists').length;
  const hostiles = state.pawns.filter(hostile).length;
  const defenseStatus: HudDisclosureMetric['status'] =
    hostiles > 0 ? 'critical' : armed < Math.ceil(pop * 0.5) ? 'warn' : 'good';

  const makeMetric = (
    m: Omit<HudDisclosureMetric, 'expanded' | 'ariaSummary'>
  ): HudDisclosureMetric => {
    const isExpanded = expanded.has(m.id);
    return {
      ...m,
      expanded: isExpanded,
      ariaSummary: `${m.label}: ${m.valueText} (${m.status}). Cause: ${m.cause}. Action: ${m.actionLabel}.`,
    };
  };

  const primaryMetrics: HudDisclosureMetric[] = [
    makeMetric({
      id: 'food',
      tier: 'primary',
      label: 'Food',
      valueText: `${meals} meals`,
      numericValue: meals,
      status: foodStatus,
      cause:
        hungryCount > 0
          ? `${hungryCount} colonist(s) currently hungry; ${rawFood} raw food in pantry.`
          : `${meals} cooked meals and ${rawFood} raw food available for ${pop} settlers.`,
      actionLabel: foodStatus === 'good' ? 'Inspect kitchen menu' : 'Cook meals or harvest crops',
      actionKind: 'open_kitchen',
      detailLines: [
        `Cooked meals: ${meals}`,
        `Raw food: ${rawFood}`,
        `Target buffer: ${mealTarget(state)} meals`,
      ],
    }),
    makeMetric({
      id: 'health',
      tier: 'primary',
      label: 'Health',
      valueText: injuredCount === 0 ? 'All healthy' : `${injuredCount} need care`,
      numericValue: injuredCount,
      status: healthStatus,
      cause:
        downedCount > 0
          ? `${downedCount} colonist(s) downed or bleeding.`
          : injuredCount > 0
            ? `${injuredCount} colonist(s) wounded or ill.`
            : 'No active injuries or illnesses.',
      actionLabel: injuredCount > 0 ? 'Focus patient & assign medic' : 'Check infirmary stock',
      actionKind: 'open_infirmary',
      detailLines: [
        `Medicine stock: ${Math.floor(state.resources.medicine)}`,
        `Med Beds: ${idx.structureTiles.med_bed?.length ?? 0}`,
        `Downed/bleeding: ${downedCount}`,
      ],
    }),
    makeMetric({
      id: 'shelter',
      tier: 'primary',
      label: 'Shelter',
      valueText: `${beds}/${pop} beds`,
      numericValue: beds,
      status: shelterStatus,
      cause:
        beds < pop
          ? `${pop - beds} settler(s) lack a dedicated bed.`
          : `All ${pop} colonists have beds available.`,
      actionLabel: beds < pop ? 'Build enclosed bed' : 'Inspect camp shelter',
      actionKind: 'build_bed',
      detailLines: [
        `Total beds: ${beds}`,
        `Active colonists: ${pop}`,
        `Weather: ${state.weather.type}`,
      ],
    }),
    makeMetric({
      id: 'mood',
      tier: 'primary',
      label: 'Mood',
      valueText: `${avgMood}%`,
      numericValue: avgMood,
      status: moodStatus,
      cause:
        lowMoodCount > 0
          ? `${lowMoodCount} settler(s) below 35% mood.`
          : `Colony morale averaging ${avgMood}%.`,
      actionLabel: lowMoodCount > 0 ? 'Inspect mood root causes' : 'Review camp morale',
      actionKind: 'open_mood_explainer',
      detailLines: [
        `Average mood: ${avgMood}%`,
        `Low-mood settlers: ${lowMoodCount}`,
        `Active edict: ${state.activeEdict ?? 'balanced'}`,
      ],
    }),
  ];

  const secondaryMetrics: HudDisclosureMetric[] = [
    makeMetric({
      id: 'wood',
      tier: 'secondary',
      label: 'Timber',
      valueText: `${wood} wood`,
      numericValue: wood,
      status: woodStatus,
      cause: wood < 40 ? 'Timber reserve low for walls, fuel, and beds.' : 'Timber supply steady.',
      actionLabel: wood < 40 ? 'Designate trees to chop' : 'Check timber stockpile',
      actionKind: 'order_chop',
      detailLines: [
        `Wood: ${wood}`,
        `Steel: ${Math.floor(state.resources.steel)}`,
        `Stone: ${Math.floor(state.resources.stone)}`,
      ],
    }),
    makeMetric({
      id: 'power',
      tier: 'secondary',
      label: 'Power',
      valueText: solarCount > 0 ? `${batteryCharge}% stored` : 'No grid',
      numericValue: batteryCharge,
      status: powerStatus,
      cause:
        solarCount === 0
          ? 'No solar generators built yet.'
          : `${solarCount} solar panel(s) and ${batteryCount} battery bank(s).`,
      actionLabel: solarCount === 0 ? 'Research Electricity' : 'Inspect power grid',
      actionKind: 'inspect_power',
      detailLines: [
        `Solar panels: ${solarCount}`,
        `Batteries: ${batteryCount}`,
        `Battery charge: ${batteryCharge}%`,
      ],
    }),
    makeMetric({
      id: 'defense',
      tier: 'secondary',
      label: 'Defense',
      valueText: hostiles > 0 ? `${hostiles} hostiles!` : `${armed}/${pop} armed`,
      numericValue: armed,
      status: defenseStatus,
      cause:
        hostiles > 0
          ? `${hostiles} hostile(s) currently on the map.`
          : `${armed} of ${pop} colonists carrying weapons.`,
      actionLabel: hostiles > 0 ? 'Focus threat & draft squad' : 'Queue weapons at workshop',
      actionKind: 'open_defense',
      detailLines: [
        `Armed colonists: ${armed}/${pop}`,
        `Active hostiles: ${hostiles}`,
        `Raids defeated: ${state.raidsDefeated}`,
      ],
    }),
    makeMetric({
      id: 'population',
      tier: 'secondary',
      label: 'Population',
      valueText: `${pop} settlers`,
      numericValue: pop,
      status: pop === 0 ? 'critical' : 'good',
      cause: `${pop} living colonists on Day ${state.day}.`,
      actionLabel: 'Open population group summary',
      actionKind: 'open_population_groups',
      detailLines: [
        `Living colonists: ${pop}`,
        `At camp: ${presentColonyPawns(state).length}`,
        `Colony day: ${state.day}`,
      ],
    }),
  ];

  const mapAccessibilitySummary =
    `${state.colonyName}, Day ${state.day}, ${state.biome}, weather ${state.weather.type}. ` +
    `Population ${pop}, Food ${meals} meals (${foodStatus}), Shelter ${beds}/${pop} beds (${shelterStatus}), ` +
    `Health ${injuredCount} needing care (${healthStatus}), Mood ${avgMood}% (${moodStatus})` +
    (hostiles > 0 ? `, ALERT: ${hostiles} hostiles present.` : '.');

  return {
    primaryMetrics,
    secondaryMetrics,
    expandedMetricIds: [...mod.hudDisclosure.expandedMetricIds],
    mapAccessibilitySummary,
  };
}

// ============================================================================
// RF-315 Title Screen Challenge-Code Helpers (pure, DOM/CSS-free)
// ============================================================================

export interface TitleChallengeColonyConfig {
  colonyName: string;
  biome: BiomeType;
  difficulty: DifficultyType;
  scenario: ScenarioType;
  crew: Pawn[];
  landingSeed?: number;
  firstRoof?: boolean;
  lastMeal?: boolean;
  firstLightPrototype?: boolean;
  earlyStoryPrototypes?: boolean;
}

const DEFAULT_TITLE_CHALLENGE_SEED = 154029;

/**
 * Produces a privacy-safe shareable RF1 challenge code for the Title screen.
 * Uses only deterministic world/run parameters — never colony names, notes, or keys.
 */
export function buildShareableTitleChallengeCode(
  preview: GameState | null | undefined,
  fallbackPreset?: ChallengePreset
): string {
  if (preview) {
    return encodeStateChallengeCode(preview);
  }
  if (fallbackPreset) {
    return encodeChallengeCode(fallbackPreset.config);
  }
  return encodeChallengeCode({
    seed: DEFAULT_TITLE_CHALLENGE_SEED,
    biome: 'temperate',
    difficulty: 'chill',
    scenario: 'crashlanded',
    flags: { firstRoof: true },
  });
}

/**
 * Converts a validated ChallengeConfig into a runnable ColonyConfig for TitleDashboard.
 */
export function buildColonyConfigFromChallenge(
  config: ChallengeConfig,
  presetName?: string
): TitleChallengeColonyConfig {
  const crew = generateStartingCrew(config.scenario, true);
  const safeName = (presetName?.trim() || `Challenge ${String(config.seed).padStart(6, '0')}`).slice(0, 32);
  return {
    colonyName: safeName,
    biome: config.biome,
    difficulty: config.difficulty,
    scenario: config.scenario,
    crew,
    landingSeed: config.seed,
    firstLightPrototype: config.flags.firstLight,
    earlyStoryPrototypes: config.flags.earlyStory,
    firstRoof: config.flags.firstRoof,
    lastMeal: config.flags.lastMeal,
  };
}

