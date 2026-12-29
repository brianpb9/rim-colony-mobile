import { housingShape } from '../game/ai/projectSites';
import { projectLabel } from '../game/ai/planTypes';
import React, { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, BookOpen, Bot, Brain, Building2, Captions, ClipboardList, Coffee, Coins, Compass, Crosshair, Crown, DoorClosed, DoorOpen, Focus, Gamepad2, Globe, GraduationCap, Hammer, History, Pause, Play, Radio, Rocket, ScanEye, Shield, Skull, Sparkles, Wine, X, Zap } from 'lucide-react';
import { handsFreeActive, handsFreeAvailable, type LivingEvent } from '../game/ai/living';
import * as adviserModule from '../game/ai/adviser';
import { analyzeAllRooms } from '../game/ai/roomDynamics';
import { getColonyIndex } from '../game/colonyIndex';
import { getPendingMortalChoices, type MortalChoiceRecord } from '../game/combat/tacticalMedicine17';
import { getAlienPhysicalGridSummary, getColonyPower } from '../game/engine';
import {
  prioritizeSingleMapEvent,
  selectOnMapSceneCue,
  type PrioritizedMapEvent,
  type SceneCueCandidate,
} from '../game/platform/uxAndContent18';
import { evaluateMarketOpportunitySummary } from '../game/production/supplyLogistics15';
import { getStoryletDirectorSummary, type StoryletRecord } from '../game/story/storyletDirector18';
import type { AiMindStreamState } from '../game/systems/aiThoughtStream';
import { getCityMasterplanReport } from '../game/systems/cityMasterplan';
import {
  CIVILIZATION_STAGES,
  evaluateCivilizationMission,
  type CivilizationStageNumber,
} from '../game/systems/civilizationMissionDirector';
import {
  TOWN_FESTIVAL_CATALOG,
  deserializeLivingTownMemoirs,
  type LivingTownMemoirsState,
} from '../game/systems/livingTownMemoirs';
import {
  DEFAULT_HOME_PLANET_NAME,
  EXOPLANET_CATALOG,
  deserializeOffworldMigration,
  type ExoplanetId,
  type OffworldMigrationState,
} from '../game/systems/offworldMigration';
import {
  RIVAL_EMPIRE_CATALOG,
  deserializeRivalGeopolitics,
  type RivalGeopoliticsState,
} from '../game/systems/rivalGeopolitics';
import { BattleScalesBar, hasActiveRaidForBattleScales } from './BattleScalesBar';
import { CharacterPortraitSVG } from './CharacterPortraitSVG';
import { phoneLink, resolveLiveAiMindResolution, type PhoneDecisionTrace } from './PhoneBrain';
import { WatchPanels, type Panel } from './WatchPanels';
import { WatchDirector, visibleScenes, crewHere, present, eventClock, watchActivity, watchObservation, watchTopic, type Scene } from './watchDirector';
import './WatchBar.css';
import type { GameState, Pawn, StructureType } from '../game/types';
import type { Point, Project } from '../game/ai/planTypes';
import { focusProject } from '../game/ai/projects';
import { isAtCamp, getPawnJourney } from '../game/character/journey';
import { planTarget, type PlanTarget } from './planTarget';

const LazyAiMindFeedPanel = lazy(() => import('./AiMindFeedPanel'));


// A project owner isn't necessarily the person doing this task. Only highlight
// actual workers with a matching job target, including player-designated trees.
export function isProjectJob(pawn: Pawn, plan: Project): boolean {
  if (pawn.dead || pawn.downed || !isAtCamp(pawn) || pawn.drafted) return false;
  const { type, targetX: x, targetY: y } = pawn.job;
  if (type === 'chop' && plan.status === 'gathering') {
    return plan.trees.some(t => t.x === x && t.y === y);
  }
  const site = plan.site;
  if (!site || x == null || y == null) return false;
  if (plan.goal==='table' && type==='eat') return site.x===x && site.y===y;
  if (plan.goal === 'desk' && type === 'research') return site.x === x && site.y === y;
  if (type !== 'build' || plan.status !== 'building') return false;
  if (plan.goal !== 'dorm') return site.x === x && site.y === y;
  return plan.goal === 'dorm' && housingShape(plan.housing).cells.some(c => site.x + c.dx === x && site.y + c.dy === y);
}

function recentSiteNews(state: GameState, plan: Project) {
  return state.alerts.find(a => a.severity === 'good' && a.projectId === plan.id &&
    state.gameTime - a.createdAt < 7);
}

// Don't cut away from construction or the first night to frame a new
// suggestion. The plans sheet can still open the next pending proposal.
export function watchProject(state: GameState) {
  const projects = state.autonomy?.projects;
  const next = focusProject(state);
  return projects?.find(p => p.status === 'building' || p.status === 'gathering')
    ?? projects?.find(p => (p.status === 'operational' || p.status === 'used') && recentSiteNews(state,p))
    ?? (next && !['used','operational','cancelled'].includes(next.status) ? next : undefined);
}

export { watchActivity } from './watchDirector';

export function watchFollowLabel(
  follow: string | null,
  followedName?: string,
  projectView?: boolean
): string {
  if (follow === 'director') return 'Auto';
  return followedName ?? (projectView ? 'Plan' : 'Free');
}

export function watchSubject(state: GameState, follow: string | null, plan?: Project): Pawn | Point | undefined {
  if (!follow || follow === 'director') return undefined;
  if (follow.startsWith('place:')) {
    const [x,y] = follow.slice(6).split(',').map(Number);
    if (Number.isFinite(x) && Number.isFinite(y)) return {x,y};
    return;
  }
  if (follow !== 'project') {
    return state.pawns.find(p => p.id === follow && !p.dead && isAtCamp(p));
  }
  if (!plan) return undefined;
  // Stay with the cutter until the tree falls. Once walls go up, keep a
  // steady overview of the room instead of jumping between builders.
  if (plan.status === 'gathering') {
    const cutter = state.pawns.find(p => isProjectJob(p, plan));
    if (cutter) return cutter;
    const tree = plan.trees.find(t => state.tiles[t.y]?.[t.x]?.natural === 'tree');
    if (tree) return { x: tree.x + 0.5, y: tree.y + 0.5 };
  }
  if (plan.site) return {
    x: plan.site.x + (plan.goal === 'dorm' ? housingShape(plan.housing).width / 2 : 0.5),
    y: plan.site.y + (plan.goal === 'dorm' ? housingShape(plan.housing).height / 2 : 0.5),
  };
  return state.pawns.find(p => p.id === plan.ownerId && !p.dead && isAtCamp(p));
}

// Bind the message and its destination together, even while following a
// particular worker. The newly proposed desk must never take over dorm news.
function watchMessage(state: GameState, follow: string | null, plan?: Project) {
  const danger = state.alerts.find(a => a.severity === 'danger' && state.gameTime - a.createdAt < 7);
  if (danger) return { text: danger.title, urgent: true };
  if (state.pauseReason === 'background') return { text: 'Paused while away · Tap play to continue' };
  const favor = state.alerts.find(a=>a.actorId && !a.projectId && a.severity==='good' && state.gameTime-a.createdAt<7);
  const project = plan && planTarget(state, plan, 'watch');
  if (plan && project?.result) {
    const news = recentSiteNews(state, plan);
    const text = plan.status === 'used' && news ? news.title : project.summary;
    return { text, target: project };
  }
  const news = state.alerts.find(a => a.projectId && a.severity === 'good' && state.gameTime - a.createdAt < 7);
  if (news?.projectId && !state.autonomy?.projects.some(p => p.id === news.projectId)) {
    const target: PlanTarget = {projectId: news.projectId, actorId: news.actorId, result: true,
      summary: news.title, source: 'watch'};
    return { text: news.title, target };
  }
  if (favor) return {text:favor.detail};
  if (plan?.blocked) return { text: plan.blocked, target: project };
  if (plan && (plan.status === 'building' || plan.status === 'gathering')) {
    const workers = state.pawns.filter(p => isProjectJob(p, plan));
    const worker = workers.find(p => p.id === follow) ?? workers[0];
    const action = plan.status === 'building' ? `${projectLabel(plan, true)} · ${plan.completed}/${plan.total} built`
      : worker ? watchActivity(worker) : 'Waiting for timber';
    return { text: worker ? `${worker.name} · ${action}` : action, target: project };
  }
  if (follow && follow !== 'project') {
    const pawn = state.pawns.find(p => p.id === follow);
    if (!pawn || pawn.dead) return { text: pawn ? `${pawn.name} has fallen` : 'No longer in camp' };
    if (!isAtCamp(pawn)) return { text: getPawnJourney(state, pawn)?.summary ?? 'Away from camp' };
    return { text: `${pawn.name} · ${watchActivity(pawn)}` };
  }
  if (plan) {
    const proposer = state.pawns.find(p => p.id === plan.proposerId);
    return { text: plan.status === 'paused' ? `${projectLabel(plan, true)} · On hold`
      : `${proposer?.name ?? 'Crew'} suggests ${plan.goal === 'wood' ? 'gathering timber' : (plan.housing === 'bed' ? 'an ' : 'a ') + projectLabel(plan, true).toLowerCase()}`, target: project };
  }
  return { text: 'View colony plans' };
}

export interface WatchSpotlightItem {
  id: string;
  source: 'map_event' | 'scene_cue';
  category: string;
  severity: 'info' | 'good' | 'warn' | 'danger';
  badge: string;
  headline: string;
  subline: string;
  actionHint: string;
  followTarget: string | null;
  focusX?: number;
  focusY?: number;
  actorId?: string;
  suppressedCount: number;
  calmVarietyUsed: boolean;
  repeatedTopicBlocked: boolean;
}

export interface WatchCouncilTickerItem {
  id: string;
  source: 'phone_brain' | 'council_feed' | 'living_decision';
  status: 'applied' | 'rejected' | 'fallback';
  leaderLabel: string;
  crewLabel: string;
  line: string;
  actorId?: string;
  followTarget: string | null;
}

export type WatchDistrictKind = 'workshop' | 'tavern' | 'cafe' | 'rec_hall';

export interface WatchDistrictChip {
  kind: WatchDistrictKind;
  label: 'Workshop' | 'Tavern' | 'Cafe' | 'Rec Hall';
  count: number;
  indoors: boolean;
  focusTarget: string | null;
}

export interface WatchTradePulseItem {
  kind: 'contract_ready' | 'market_boom';
  label: string;
  compactLabel: string;
  detail: string;
  readyContractCount: number;
  topContractId: string | null;
  topContractPayout: number;
  marketEventName: string;
  boomCommodityLabel: string | null;
  boomDeltaPct: number;
}

/**
 * Formats the WatchBar Market Boom / Contract pill cleanly by viewport width:
 * narrow portrait (< 480px) drops the verbose "Market Boom · " prefix (e.g. "Medicine +25%")
 * so nothing truncates mid-delta, while landscape/wide (>= 480px) keeps the full label.
 */
export function formatWatchTradePulseLabel(
  tradePulse: Pick<
    WatchTradePulseItem,
    'kind' | 'label' | 'compactLabel' | 'boomCommodityLabel' | 'boomDeltaPct'
  >,
  viewportWidth?: number
): string {
  if (typeof viewportWidth === 'number' && viewportWidth < 480 && tradePulse.kind === 'market_boom') {
    if (tradePulse.compactLabel) return tradePulse.compactLabel;
    if (tradePulse.boomCommodityLabel) {
      return `${tradePulse.boomCommodityLabel} +${tradePulse.boomDeltaPct}%`;
    }
  }
  return tradePulse.label;
}

export interface WatchBarViewModel {
  spotlight: WatchSpotlightItem | null;
  suppressedCalloutCount: number;
  competingCalloutCount: 0 | 1;
  crisisBannerActive: boolean;
  crisisBannerText: string | null;
  councilTicker: WatchCouncilTickerItem | null;
  districts: WatchDistrictChip[];
  tradePulse: WatchTradePulseItem | null;
  pendingStorylet: StoryletRecord | null;
  pendingMortalChoice: MortalChoiceRecord | null;
  calmVarietyUsed: boolean;
  repeatedTopicBlocked: boolean;
}

interface CouncilFeedEntryShape {
  id?: string;
  at?: number;
  role?: 'leader' | 'crew';
  provider?: string;
  model?: string;
  proposal?: string;
  status?: 'applied' | 'rejected' | 'fallback';
  reason?: string;
  actor?: string;
  actorId?: string;
}

interface PhoneBrainTraceShape extends Partial<PhoneDecisionTrace> {
  proposal?: string;
  status?: 'applied' | 'rejected' | 'fallback';
  reason?: string;
}

type StateWithOptionalCouncil = GameState & {
  phoneBrain?: {
    lastDecisionTrace?: PhoneBrainTraceShape | null;
    councilFeed?: CouncilFeedEntryShape[];
  };
  councilFeed?: CouncilFeedEntryShape[];
};

const JOB_LABELS: Record<string, string> = {
  build: 'Build',
  cook: 'Cook',
  harvest: 'Harvest',
  mine: 'Mine',
  research: 'Research',
  chop: 'Chop wood',
  haul: 'Haul',
  tend: 'Medical care',
  rescue: 'Rescue',
};

function humanizeJobLabel(raw?: string): string {
  if (!raw || !raw.trim()) return 'Colony task';
  const key = raw.trim().toLowerCase();
  if (JOB_LABELS[key]) return JOB_LABELS[key];
  const cleaned = raw.trim().replace(/_/g, ' ');
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function compactText(raw: string | undefined, maxLen: number): string {
  const cleaned = (raw ?? '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  if (cleaned.length <= maxLen) return cleaned;
  return cleaned.slice(0, Math.max(1, maxLen - 1)).trimEnd() + '…';
}

function resolveFocusTarget(state: GameState, actorId?: string, focusX?: number, focusY?: number): string | null {
  if (actorId && present(state, actorId)) return actorId;
  if (typeof focusX === 'number' && Number.isFinite(focusX) && typeof focusY === 'number' && Number.isFinite(focusY)) {
    return `place:${Number(focusX.toFixed(1))},${Number(focusY.toFixed(1))}`;
  }
  return null;
}

function spotlightBadgeForCategory(category: string): string {
  switch (category) {
    case 'combat':
      return 'Threat';
    case 'fire':
    case 'hazard':
      return 'Fire';
    case 'medical':
      return 'Medical';
    case 'story':
      return 'Story';
    case 'supply':
      return 'Supply';
    case 'project':
      return 'Plan';
    case 'shelter':
      return 'Shelter';
    case 'craft':
      return 'Craft';
    case 'social':
      return 'Camp';
    case 'calm_life':
    case 'calm':
      return 'Routine';
    default:
      return 'Scene';
  }
}

function spotlightSeverityForCue(cue: SceneCueCandidate): WatchSpotlightItem['severity'] {
  if (cue.category === 'hazard' || cue.category === 'combat' || cue.category === 'medical') return 'danger';
  if (cue.category === 'story' || cue.category === 'supply') return 'warn';
  if (cue.category === 'social') return 'good';
  return 'info';
}

function spotlightFromMapEvent(
  state: GameState,
  ev: PrioritizedMapEvent,
  suppressedCount: number,
  calmVarietyUsed: boolean,
  repeatedTopicBlocked: boolean
): WatchSpotlightItem {
  return {
    id: ev.id,
    source: 'map_event',
    category: ev.category,
    severity: ev.severity,
    badge: spotlightBadgeForCategory(ev.category),
    headline: ev.title,
    subline: ev.summary,
    actionHint: ev.nextAction,
    followTarget: resolveFocusTarget(state, ev.actorId, ev.focusX, ev.focusY),
    focusX: ev.focusX,
    focusY: ev.focusY,
    actorId: ev.actorId,
    suppressedCount,
    calmVarietyUsed,
    repeatedTopicBlocked,
  };
}

function spotlightFromSceneCue(
  state: GameState,
  cue: SceneCueCandidate,
  suppressedCount: number,
  calmVarietyUsed: boolean,
  repeatedTopicBlocked: boolean
): WatchSpotlightItem {
  return {
    id: cue.id,
    source: 'scene_cue',
    category: cue.category,
    severity: spotlightSeverityForCue(cue),
    badge: spotlightBadgeForCategory(cue.category),
    headline: cue.headline,
    subline: cue.subline,
    actionHint: cue.actionHint,
    followTarget: resolveFocusTarget(state, cue.actorId, cue.focusX, cue.focusY),
    focusX: cue.focusX,
    focusY: cue.focusY,
    actorId: cue.actorId,
    suppressedCount,
    calmVarietyUsed,
    repeatedTopicBlocked,
  };
}

function readCouncilFeedEntries(state: GameState): CouncilFeedEntryShape[] {
  const reader = adviserModule as unknown as {
    getCouncilFeed?: (s: GameState) => CouncilFeedEntryShape[];
  };
  if (typeof reader.getCouncilFeed === 'function') {
    const live = reader.getCouncilFeed(state);
    if (Array.isArray(live) && live.length > 0) return live;
  }
  const opt = state as StateWithOptionalCouncil;
  if (Array.isArray(opt.councilFeed) && opt.councilFeed.length > 0) return opt.councilFeed;
  if (Array.isArray(opt.phoneBrain?.councilFeed) && opt.phoneBrain.councilFeed.length > 0) {
    return opt.phoneBrain.councilFeed;
  }
  return [];
}

function buildCouncilTicker(state: GameState): WatchCouncilTickerItem | null {
  const opt = state as StateWithOptionalCouncil;
  const trace: PhoneBrainTraceShape | undefined =
    phoneLink(state)?.trace ?? opt.phoneBrain?.lastDecisionTrace ?? undefined;

  if (trace && (trace.job || trace.proposal)) {
    const leaderModel = compactText(trace.leaderModel, 22);
    const crewModel = compactText(trace.crewModel, 18);
    const jobText = humanizeJobLabel(trace.proposal || trace.job);
    const modePrefix = trace.mode === 'priority' ? 'Priority ' : '';
    const leaderLabel = `Leader${leaderModel ? ` (${leaderModel})` : ''}: ${modePrefix}${jobText}`;
    const accepted = trace.status ? trace.status === 'applied' : Boolean(trace.accepted);
    const status: WatchCouncilTickerItem['status'] =
      trace.status === 'fallback' ? 'fallback' : accepted ? 'applied' : 'rejected';
    let crewLabel: string;
    if (accepted) {
      const actorText = compactText(trace.actor, 20);
      crewLabel = `Crew${crewModel ? ` (${crewModel})` : ''}: ${actorText ? `${actorText} executing` : 'Accepted'}`;
    } else {
      const reason = compactText(trace.blocker || trace.reason || 'Local rules held', 38);
      crewLabel = `Crew${crewModel ? ` (${crewModel})` : ''}: ${status === 'fallback' ? 'Fallback' : 'Refused'} (${reason})`;
    }
    return {
      id: `council-trace-${trace.plan || trace.job || 'latest'}`,
      source: 'phone_brain',
      status,
      leaderLabel,
      crewLabel,
      line: `${leaderLabel} → ${crewLabel}`,
      actorId: trace.actorId,
      followTarget: resolveFocusTarget(state, trace.actorId),
    };
  }

  const feed = readCouncilFeedEntries(state);
  if (feed.length > 0) {
    const latestLeader = [...feed].reverse().find((e) => e.role === 'leader');
    const latestCrew = [...feed].reverse().find((e) => e.role === 'crew');
    const latest = latestCrew ?? latestLeader ?? feed[feed.length - 1];
    const status: WatchCouncilTickerItem['status'] =
      latest.status === 'rejected' ? 'rejected' : latest.status === 'fallback' ? 'fallback' : 'applied';
    const leaderModel = compactText(latestLeader?.model, 22);
    const crewModel = compactText(latestCrew?.model, 18);
    const leaderProposal = compactText(latestLeader?.proposal || latest.proposal || 'Colony priority', 30);
    const leaderLabel = `Leader${leaderModel ? ` (${leaderModel})` : ''}: ${leaderProposal}`;
    const crewOutcomeVerb = status === 'applied' ? 'Executing' : status === 'fallback' ? 'Fallback' : 'Refused';
    const crewReason = compactText(latestCrew?.reason || latest.reason, 36);
    const crewActor = compactText(latestCrew?.actor || latest.actor, 18);
    const crewDetail = crewActor
      ? `${crewActor} ${crewOutcomeVerb.toLowerCase()}${crewReason ? ` (${crewReason})` : ''}`
      : `${crewOutcomeVerb}${crewReason ? ` (${crewReason})` : ''}`;
    const crewLabel = `Crew${crewModel ? ` (${crewModel})` : ''}: ${crewDetail}`;
    const actorId = latestCrew?.actorId ?? latest.actorId;
    return {
      id: latest.id || `council-feed-${feed.length}`,
      source: 'council_feed',
      status,
      leaderLabel,
      crewLabel,
      line: `${leaderLabel} → ${crewLabel}`,
      actorId,
      followTarget: resolveFocusTarget(state, actorId),
    };
  }

  const events: LivingEvent[] = state.living?.events ?? [];
  const autopilotOrHandsFree = handsFreeActive(state) || Boolean(state.autopilot?.enabled);
  const recentWindow = autopilotOrHandsFree ? 180 : 45;
  const recentDecisions = events.filter(
    (e) => e.kind === 'decision' && (e.action === 'adviser' || autopilotOrHandsFree || state.gameTime - e.sim <= recentWindow)
  );
  const latestDecision =
    [...recentDecisions].reverse().find((e) => e.action === 'adviser') ??
    recentDecisions[recentDecisions.length - 1];
  if (!latestDecision) return null;

  const matchingEffect = [...events]
    .reverse()
    .find(
      (e) =>
        e.kind === 'effect' &&
        (e.decision === latestDecision.id || (latestDecision.plan && e.plan === latestDecision.plan && e.sim >= latestDecision.sim))
    );
  const actor = state.pawns.find((p) => p.id === (matchingEffect?.actor ?? latestDecision.actor));
  const actorName = actor?.name ?? 'Crew';
  const choiceLabel = latestDecision.choice ? humanizeJobLabel(latestDecision.choice) : watchTopic(latestDecision);
  const leaderLabel = `Leader: ${compactText(choiceLabel, 28)}`;

  const refusalHint = `${latestDecision.why ?? ''} ${latestDecision.text ?? ''}`.toLowerCase();
  const isRefused =
    !matchingEffect &&
    /(refus|reject|held|hold|blocked|decline|wait for safe|unsafe|local ai kept)/.test(refusalHint);
  const status: WatchCouncilTickerItem['status'] = isRefused ? 'rejected' : 'applied';
  const crewDetail = matchingEffect
    ? compactText(matchingEffect.after || matchingEffect.text, 40)
    : isRefused
      ? `Refused (${compactText(latestDecision.why || latestDecision.text, 34)})`
      : compactText(latestDecision.text, 40);
  const crewLabel = `Crew (${actorName}): ${crewDetail}`;

  return {
    id: latestDecision.id,
    source: 'living_decision',
    status,
    leaderLabel,
    crewLabel,
    line: `${leaderLabel} → ${crewLabel}`,
    actorId: actor?.id ?? latestDecision.actor,
    followTarget: resolveFocusTarget(state, actor?.id ?? latestDecision.actor, matchingEffect?.x ?? latestDecision.x, matchingEffect?.y ?? latestDecision.y),
  };
}

const PRODUCTION_STATIONS: readonly StructureType[] = [
  'forge',
  'mill',
  'sewing_table',
  'herb_bench',
];

function firstLiveStructureTarget(state: GameState, types: readonly StructureType[]): { count: number; target: string | null } {
  const idx = getColonyIndex(state);
  let count = 0;
  let target: string | null = null;
  for (const st of types) {
    const tiles = idx.structureTiles[st];
    if (!tiles?.length) continue;
    for (const tile of tiles) {
      if (!tile.structure || tile.structure.hp <= 0 || tile.fire || tile.designation === 'deconstruct') continue;
      count += 1;
      if (!target) target = `place:${tile.x + 0.5},${tile.y + 0.5}`;
    }
  }
  return { count, target };
}

export function buildWatchDistrictChips(state: GameState): WatchDistrictChip[] {
  const rooms = analyzeAllRooms(state);
  const chips: WatchDistrictChip[] = [];

  const workshopRooms = rooms.filter((r) => r.dynamicFunction === 'production_hall');
  const workshopTiles = firstLiveStructureTarget(state, PRODUCTION_STATIONS);
  if (workshopRooms.length > 0 || workshopTiles.count > 0) {
    chips.push({
      kind: 'workshop',
      label: 'Workshop',
      count: Math.max(workshopRooms.length, workshopTiles.count),
      indoors: workshopRooms.length > 0,
      focusTarget: workshopTiles.target,
    });
  }

  const tavernRooms = rooms.filter((r) => r.dynamicFunction === 'tavern');
  const tavernTiles = firstLiveStructureTarget(state, ['tavern_bar']);
  if (tavernRooms.length > 0 || tavernTiles.count > 0) {
    chips.push({
      kind: 'tavern',
      label: 'Tavern',
      count: Math.max(tavernRooms.length, tavernTiles.count),
      indoors: tavernRooms.length > 0,
      focusTarget: tavernTiles.target,
    });
  }

  const cafeRooms = rooms.filter((r) => r.dynamicFunction === 'hearth_cafe');
  const cafeTiles = firstLiveStructureTarget(state, ['hearth_cafe']);
  if (cafeRooms.length > 0 || cafeTiles.count > 0) {
    chips.push({
      kind: 'cafe',
      label: 'Cafe',
      count: Math.max(cafeRooms.length, cafeTiles.count),
      indoors: cafeRooms.length > 0,
      focusTarget: cafeTiles.target,
    });
  }

  const recRooms = rooms.filter((r) => r.dynamicFunction === 'entertainment_hall');
  const recTiles = firstLiveStructureTarget(state, ['game_hall']);
  if (recRooms.length > 0 || recTiles.count > 0) {
    chips.push({
      kind: 'rec_hall',
      label: 'Rec Hall',
      count: Math.max(recRooms.length, recTiles.count),
      indoors: recRooms.length > 0,
      focusTarget: recTiles.target,
    });
  }

  return chips;
}

export interface WatchPhysicalInnGuest {
  id: string;
  name: string;
  x: number;
  y: number;
}

export interface WatchActiveDecree {
  text: string;
  focus?: string;
}

export interface WatchElectedLeader {
  id: string;
  name: string;
  atCamp: boolean;
}

export interface WatchVillageHudSummary {
  gatesOpen: boolean;
  physicalInnGuests: WatchPhysicalInnGuest[];
  activeDecree: WatchActiveDecree | null;
  electedLeader: WatchElectedLeader | null;
  enclosedRoomCount: number;
}

/**
 * Formats the compact WatchBar Leader / Decree pill text cleanly for both
 * Day-1 elected Leaders (before the first council speech) and active decrees.
 */
export function formatWatchLeaderPillText(
  summary: Pick<WatchVillageHudSummary, 'electedLeader' | 'activeDecree'>
): string | null {
  const leaderName = summary.electedLeader?.name?.trim() || '';
  const decreeText = summary.activeDecree?.text?.trim() || '';
  if (leaderName && decreeText) return `Leader: ${leaderName} · ${decreeText}`;
  if (decreeText) return `Leader Decree · ${decreeText}`;
  if (leaderName) return `Leader: ${leaderName}`;
  return null;
}

/**
 * Pure read-only summary for the compact Watch Mode village pulse strip:
 * wanderer gate status, physical Frontier Inn guests walking on the map,
 * active elected Leader / Mayor (even on Day 1 before first council speech),
 * latest Leader LLM decree (leader_speech / strategic_note), and enclosed room count.
 */
export function buildWatchVillageHudSummary(state: GameState): WatchVillageHudSummary {
  const gatesOpen = state.autopilot?.invite === true;

  const physicalInnGuests: WatchPhysicalInnGuest[] = (state.pawns ?? [])
    .filter((p) => p.id.startsWith('inn_') && p.faction === 'visitor' && !p.dead && isAtCamp(p))
    .map((p) => ({
      id: p.id,
      name: adviserModule.sanitizeCouncilText(p.name, 28) || 'Inn Guest',
      x: p.x,
      y: p.y,
    }));

  const livingColonists = (state.pawns ?? []).filter((p) => p.faction === 'colony' && !p.dead);
  const latestActiveTerm =
    Array.isArray(state.mayorHistory) && state.mayorHistory.length > 0
      ? state.mayorHistory[state.mayorHistory.length - 1]
      : undefined;
  const termLeader =
    latestActiveTerm && !latestActiveTerm.ended && !latestActiveTerm.diedDay
      ? livingColonists.find((p) => p.id === latestActiveTerm.pawnId)
      : undefined;
  const leaderPawn =
    (state.mayorId ? livingColonists.find((p) => p.id === state.mayorId) : undefined) ??
    livingColonists.find((p) => p.isMayor === true) ??
    termLeader;
  const electedLeader: WatchElectedLeader | null = leaderPawn
    ? {
        id: leaderPawn.id,
        name: adviserModule.sanitizeCouncilText(leaderPawn.name, 24) || 'Leader',
        atCamp: isAtCamp(leaderPawn),
      }
    : null;

  const directives = adviserModule.getCivDirectives(state);
  const rawDecreeText = directives?.lastLeaderSpeech || directives?.strategicNote || '';
  const cleanDecreeText = rawDecreeText
    ? adviserModule.sanitizeCouncilText(rawDecreeText, 120)
    : '';
  const activeDecree: WatchActiveDecree | null = cleanDecreeText
    ? {
        text: cleanDecreeText,
        ...(directives?.districtFocus ? { focus: directives.districtFocus } : {}),
      }
    : null;

  const enclosedRoomCount = getColonyIndex(state).rooms.size;

  return {
    gatesOpen,
    physicalInnGuests,
    activeDecree,
    electedLeader,
    enclosedRoomCount,
  };
}

/**
 * Pure read-only Frontier Trade Pulse selector for WatchBar.
 * Surfaces a compact pill during calm non-raid moments when either:
 * 1) an Artisan Guild Contract is ready to fulfill from colony stock, OR
 * 2) a major Regional Market Boom (+20% or higher) is active.
 * Returns `null` during raids, crises, or normal steady/glut market periods.
 */
export function buildWatchTradePulse(state: GameState): WatchTradePulseItem | null {
  if (!state || state.gameOver || state.victory) return null;
  if (state.pendingRaidNegotiation || state.defense) return null;

  const pawns = Array.isArray(state.pawns) ? state.pawns : [];
  const hasActiveHostile = pawns.some(
    (p) =>
      (p.faction === 'raider' || p.faction === 'animal') &&
      !p.dead &&
      !p.downed &&
      !p.fleeing &&
      isAtCamp(p)
  );
  if (hasActiveHostile) return null;

  const hasFire = getColonyIndex(state).fireTiles.length > 0;
  if (hasFire) return null;

  const foodEmpty = (state.resources?.meal ?? 0) < 1 && (state.resources?.raw_food ?? 0) < 1;
  if (foodEmpty) return null;

  const recentDangerAlert = (state.alerts ?? []).some(
    (a) => a.severity === 'danger' && state.gameTime - a.createdAt < 7
  );
  if (recentDangerAlert) return null;

  const summary = evaluateMarketOpportunitySummary(state);
  const readyContracts = summary.readyContracts;

  const topBoom = summary.commodities
    .filter((c) => c.deltaPct >= 20)
    .sort((a, b) => b.deltaPct - a.deltaPct || a.resource.localeCompare(b.resource))[0];

  if (readyContracts.length > 0) {
    const top = readyContracts[0];
    const readyCount = readyContracts.length;
    const label =
      readyCount === 1
        ? `Contract Ready · ${top.silverPayout} Silver`
        : `${readyCount} Contracts Ready`;
    const detail =
      adviserModule.sanitizeCouncilText(
        `${top.title} (${top.factionName}): deliver ${top.required} ${top.itemLabel} for ${top.silverPayout} Silver (+${top.trustGain} Trust).`,
        160
      ) || `Artisan Guild contract ready for ${top.silverPayout} Silver.`;
    return {
      kind: 'contract_ready',
      label,
      compactLabel: label,
      detail,
      readyContractCount: readyCount,
      topContractId: top.contractId,
      topContractPayout: top.silverPayout,
      marketEventName: summary.marketEventName,
      boomCommodityLabel: topBoom?.label ?? null,
      boomDeltaPct: topBoom?.deltaPct ?? 0,
    };
  }

  if (topBoom) {
    const compactLabel = `${topBoom.label} +${topBoom.deltaPct}%`;
    const label = `Market Boom · ${compactLabel}`;
    const detail =
      adviserModule.sanitizeCouncilText(
        `${summary.marketHeadline} (${summary.daysUntilMarketShift}d left). ${summary.topAction}`,
        160
      ) || `${summary.marketEventName}: ${topBoom.label} +${topBoom.deltaPct}%.`;
    return {
      kind: 'market_boom',
      label,
      compactLabel,
      detail,
      readyContractCount: 0,
      topContractId: null,
      topContractPayout: 0,
      marketEventName: summary.marketEventName,
      boomCommodityLabel: topBoom.label,
      boomDeltaPct: topBoom.deltaPct,
    };
  }

  return null;
}

/**
 * Toggles the Autopilot wanderer-gate preference (`state.autopilot.invite`) cleanly
 * without modifying any unrelated colony or autopilot state.
 */
export function toggleWatchAutopilotGates(state: GameState): boolean {
  if (state.autopilot) {
    const next = state.autopilot.invite !== true;
    state.autopilot.invite = next;
    return next;
  }
  if (handsFreeActive(state)) {
    state.autopilot = {
      enabled: true,
      invite: true,
      since: state.gameTime,
      day: state.day,
      wood: state.resources.wood,
      food: state.resources.meal,
      crew: state.pawns.filter((p) => p.faction === 'colony' && !p.dead).map((p) => p.id),
      deaths: state.memorials?.length ?? 0,
      projects: [],
    };
    return true;
  }
  return false;
}

export function buildWatchBarViewModel(state: GameState): WatchBarViewModel {
  const mapEvent = prioritizeSingleMapEvent(state);
  const sceneDecision = selectOnMapSceneCue(state);
  const sceneCue = sceneDecision.primaryCue;

  const foodEmpty = state.resources.meal < 1 && state.resources.raw_food < 1;
  const activeThreat = state.pawns.some(
    (p) => (p.faction === 'raider' || p.faction === 'animal') && !p.dead && !p.downed && !p.fleeing && isAtCamp(p)
  );
  const recentDangerAlert = state.alerts.find((a) => a.severity === 'danger' && state.gameTime - a.createdAt < 7);
  const crisisBannerActive = Boolean(activeThreat || foodEmpty || recentDangerAlert);
  const crisisBannerText = activeThreat
    ? 'Threat at camp'
    : recentDangerAlert
      ? recentDangerAlert.title
      : foodEmpty
        ? 'No food in stock'
        : null;

  const suppressedCount = Math.max(mapEvent?.queuedSecondaryCount ?? 0, sceneDecision.suppressedCount);

  let spotlight: WatchSpotlightItem | null = null;
  const mapEventIsCritical = Boolean(mapEvent && (mapEvent.severity === 'danger' || mapEvent.priority >= 90));
  const sceneCueIsCritical = Boolean(sceneCue && sceneCue.priority >= 90);

  if (mapEventIsCritical || sceneCueIsCritical) {
    if (mapEvent && (!sceneCue || mapEvent.priority >= sceneCue.priority)) {
      spotlight = spotlightFromMapEvent(
        state,
        mapEvent,
        suppressedCount,
        sceneDecision.calmVarietyUsed,
        sceneDecision.repeatedTopicBlocked
      );
    } else if (sceneCue) {
      spotlight = spotlightFromSceneCue(
        state,
        sceneCue,
        suppressedCount,
        sceneDecision.calmVarietyUsed,
        sceneDecision.repeatedTopicBlocked
      );
    }
  } else if (mapEvent && (mapEvent.category === 'story' || mapEvent.category === 'supply')) {
    if (sceneCue && sceneCue.priority > mapEvent.priority) {
      spotlight = spotlightFromSceneCue(
        state,
        sceneCue,
        suppressedCount,
        sceneDecision.calmVarietyUsed,
        sceneDecision.repeatedTopicBlocked
      );
    } else {
      spotlight = spotlightFromMapEvent(
        state,
        mapEvent,
        suppressedCount,
        sceneDecision.calmVarietyUsed,
        sceneDecision.repeatedTopicBlocked
      );
    }
  } else if (sceneCue) {
    spotlight = spotlightFromSceneCue(
      state,
      sceneCue,
      suppressedCount,
      sceneDecision.calmVarietyUsed,
      sceneDecision.repeatedTopicBlocked
    );
  } else if (mapEvent) {
    spotlight = spotlightFromMapEvent(
      state,
      mapEvent,
      suppressedCount,
      sceneDecision.calmVarietyUsed,
      sceneDecision.repeatedTopicBlocked
    );
  } else if (crisisBannerText) {
    spotlight = {
      id: recentDangerAlert ? `alert-${recentDangerAlert.id}` : activeThreat ? 'crisis-threat' : 'crisis-food',
      source: 'map_event',
      category: activeThreat ? 'combat' : recentDangerAlert ? 'hazard' : 'supply',
      severity: activeThreat || recentDangerAlert ? 'danger' : 'warn',
      badge: activeThreat ? 'Threat' : recentDangerAlert ? 'Alert' : 'Supply',
      headline: crisisBannerText,
      subline: recentDangerAlert?.detail || (foodEmpty ? 'Cook meals or harvest nearby food.' : 'Check perimeter immediately.'),
      actionHint: foodEmpty ? 'Open Colony Plans or harvest berries.' : 'Focus camp perimeter.',
      followTarget: null,
      suppressedCount,
      calmVarietyUsed: false,
      repeatedTopicBlocked: false,
    };
  }

  const storyletSummary = getStoryletDirectorSummary(state);
  const pendingStorylet =
    storyletSummary.activeStorylet && storyletSummary.activeStorylet.status === 'pending'
      ? storyletSummary.activeStorylet
      : null;
  const pendingMortalChoice = getPendingMortalChoices(state)[0] ?? null;

  return {
    spotlight,
    suppressedCalloutCount: suppressedCount,
    competingCalloutCount: spotlight ? 1 : 0,
    crisisBannerActive,
    crisisBannerText,
    councilTicker: buildCouncilTicker(state),
    districts: buildWatchDistrictChips(state),
    tradePulse: buildWatchTradePulse(state),
    pendingStorylet,
    pendingMortalChoice,
    calmVarietyUsed: sceneDecision.calmVarietyUsed,
    repeatedTopicBlocked: sceneDecision.repeatedTopicBlocked,
  };
}

export interface WatchAiMindHudViewModel {
  label: string;
  hasLiveStream: boolean;
  hasLiveLlm: boolean;
  thoughtCount: number;
  dialogueCount: number;
  stream: AiMindStreamState;
}

/**
 * Pure zero-mutation AI Mind stream view-model for the WatchBar 1-tap AI Mind sheet.
 * Reads live `liveRuntimeBridge` thoughts/dialogues when available, or synthesizes a
 * grounded read-only snapshot from live colony telemetry on legacy/fresh saves.
 */
export function buildWatchAiMindHudViewModel(state: GameState): WatchAiMindHudViewModel {
  const res = resolveLiveAiMindResolution(state);
  return {
    label: 'AI Mind',
    hasLiveStream: res.source === 'live_bridge',
    hasLiveLlm: res.hasLiveLlm,
    thoughtCount: res.stream.thoughts.length,
    dialogueCount: res.stream.dialogues.length,
    stream: res.stream,
  };
}

export interface Wave40CivPulseViewModel {
  eraTier: number;
  eraLabel: string;
  federationMembersCount: number;
  federationName: string | null;
  federationLabel: string;
  powerArmorCount: number;
  helperMechsCount: number;
  forcesLabel: string;
  monolithLevel: 0 | 1 | 2 | 3;
  monolithLabel: string;
  gravshipModulesInstalled: number;
  gravshipModulesRequired: 4;
  gravshipReady: boolean;
  gravshipInFlight: boolean;
  gravshipLabel: string;
  endgameLabel: string;
  summaryLine: string;
}

const WAVE40_POWER_ARMOR_SUIT_IDS = new Set([
  'recon_armor',
  'marine_armor',
  'cataphract_armor',
  'power_armor',
]);

// CompactArmorySave indices in ALL_EQUIPMENT_IDS (10 weapons + ARMOR_IDS):
// 14 = recon_armor, 16 = marine_armor, 18 = cataphract_armor
const WAVE40_COMPACT_POWER_ARMOR_INDICES = new Set([14, 16, 18]);

function isWave40PowerArmorId(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const key = raw.trim().toLowerCase();
  return WAVE40_POWER_ARMOR_SUIT_IDS.has(key);
}

function asRecord(val: unknown): Record<string, unknown> | undefined {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : undefined;
}

function readWave40ActiveEra(
  stateRec: Record<string, unknown> | undefined,
  le: Record<string, unknown> | undefined
): { tier: number; label: string } {
  let tier = 1;
  let label = 'Frontier Timber';

  const arch = asRecord(le?.architecturalEvolution) ?? asRecord(stateRec?.architecturalEvolution);
  if (arch) {
    const rawTier = typeof arch.currentTier === 'number' && Number.isFinite(arch.currentTier)
      ? Math.floor(arch.currentTier)
      : 0;
    const epochId = typeof arch.epochId === 'string' ? arch.epochId : '';
    if (rawTier >= 3 || epochId === 'steel_citadel') {
      tier = 3;
      label = 'Steel & Plasteel Citadel';
    } else if (rawTier === 2 || epochId === 'stone_masonry') {
      tier = 2;
      label = 'Stone Masonry Estates';
    } else if (rawTier === 1 || epochId === 'frontier_timber') {
      tier = 1;
      label = 'Frontier Timber';
    }
  }

  const techIds: string[] = [];
  const collectTechs = (src: unknown) => {
    if (!Array.isArray(src)) return;
    for (const item of src) {
      if (typeof item === 'string' && item.trim()) {
        techIds.push(item.trim().toLowerCase());
      }
    }
  };
  collectTechs(stateRec?.deepTechUnlocked);
  collectTechs(stateRec?.unlockedTech);
  const researchRec = asRecord(stateRec?.research);
  collectTechs(researchRec?.completed);

  if (techIds.length > 0) {
    const techSet = new Set(techIds);
    const hasOrbital =
      techSet.has('gravship_propulsion') ||
      techSet.has('orbital_trade') ||
      techSet.has('biotech_gestation') ||
      techSet.has('bionics') ||
      techSet.has('power_armor') ||
      techSet.has('cataphract_armor') ||
      techSet.has('marine_armor') ||
      techSet.has('recon_armor');
    const hasMechanized =
      techSet.has('mechanized_farming') ||
      techSet.has('auto_irrigator');
    const hasIndustrial =
      techSet.has('electricity') ||
      techSet.has('metallurgy') ||
      techSet.has('vault_metallurgy') ||
      techSet.has('machining') ||
      techSet.has('fabrication');
    const hasMasonry =
      techSet.has('stonecutting') ||
      techSet.has('masonry');

    if (hasOrbital && tier < 4) {
      tier = 4;
      label = 'Biotech & Orbital';
    } else if (hasMechanized && tier < 3) {
      tier = 3;
      label = 'Mechanized Era';
    } else if (hasIndustrial && tier < 3) {
      tier = 3;
      label = 'Industrial Power';
    } else if (hasMasonry && tier < 2) {
      tier = 2;
      label = 'Stone Masonry Estates';
    }
  }

  return { tier, label };
}

function readWave40Federation(
  stateRec: Record<string, unknown> | undefined,
  le: Record<string, unknown> | undefined
): { count: number; name: string | null; label: string } {
  const fed =
    asRecord(le?.federation) ??
    asRecord(stateRec?.wave35Federation) ??
    asRecord(stateRec?.federation);

  let count = 0;
  let rawName = '';

  if (fed) {
    if (Array.isArray(fed.members)) {
      for (const m of fed.members) {
        const mRec = asRecord(m);
        if (!mRec) continue;
        if (mRec.status === 'seceded') continue;
        count += 1;
      }
      const charter = asRecord(fed.charter);
      if (typeof charter?.name === 'string') rawName = charter.name;
    } else if (Array.isArray(fed.m)) {
      for (const tuple of fed.m) {
        if (Array.isArray(tuple) && tuple.length > 0) {
          // CompactMemberTuple status index is optional; count valid member tuples
          count += 1;
        }
      }
      if (Array.isArray(fed.ch) && typeof fed.ch[0] === 'string') {
        rawName = fed.ch[0];
      }
    }
  }

  const sanitizedName = rawName ? adviserModule.sanitizeCouncilText(rawName, 28) : '';
  const name = sanitizedName || null;
  const label =
    count > 0
      ? `${count} ${count === 1 ? 'Member' : 'Members'}`
      : 'Independent';

  return { count, name, label };
}

function readWave40PowerArmorCount(
  state: GameState | null | undefined,
  stateRec: Record<string, unknown> | undefined,
  le: Record<string, unknown> | undefined
): number {
  const armory =
    asRecord(le?.rimworldArmory) ??
    asRecord(le?.weaponsArmor) ??
    asRecord(le?.rimworldWeaponsArmor) ??
    asRecord(stateRec?.rimworldArmory) ??
    asRecord(stateRec?.weaponsArmor);

  let count = 0;
  let foundArmorySource = false;

  if (armory) {
    if (Array.isArray(armory.stockpile)) {
      foundArmorySource = true;
      for (const item of armory.stockpile) {
        const rec = asRecord(item);
        if (!rec) continue;
        if (isWave40PowerArmorId(rec.id ?? rec.defId)) {
          count += 1;
        }
      }
    }
    const loadouts = asRecord(armory.colonistLoadouts) ?? asRecord(armory.loadouts);
    if (loadouts) {
      foundArmorySource = true;
      for (const loadoutVal of Object.values(loadouts)) {
        const lRec = asRecord(loadoutVal);
        if (!lRec) continue;
        const armorField = lRec.armor;
        if (Array.isArray(armorField)) {
          for (const piece of armorField) {
            const pRec = asRecord(piece);
            if (isWave40PowerArmorId(pRec ? (pRec.id ?? pRec.defId) : piece)) {
              count += 1;
            }
          }
        } else {
          const pRec = asRecord(armorField);
          if (isWave40PowerArmorId(pRec ? (pRec.id ?? pRec.defId) : armorField)) {
            count += 1;
          }
        }
      }
    }
    // CompactArmorySave format: { s: CompactItemTuple[], l: CompactLoadoutTuple[] }
    if (!foundArmorySource && (Array.isArray(armory.s) || Array.isArray(armory.l))) {
      foundArmorySource = true;
      if (Array.isArray(armory.s)) {
        for (const tuple of armory.s) {
          if (Array.isArray(tuple) && typeof tuple[1] === 'number' && WAVE40_COMPACT_POWER_ARMOR_INDICES.has(tuple[1])) {
            count += 1;
          }
        }
      }
      if (Array.isArray(armory.l)) {
        for (const lTuple of armory.l) {
          if (!Array.isArray(lTuple) || !Array.isArray(lTuple[2])) continue;
          for (const armorTuple of lTuple[2]) {
            if (
              Array.isArray(armorTuple) &&
              typeof armorTuple[1] === 'number' &&
              WAVE40_COMPACT_POWER_ARMOR_INDICES.has(armorTuple[1])
            ) {
              count += 1;
            }
          }
        }
      }
    }
  }

  if (!foundArmorySource && Array.isArray(state?.pawns)) {
    for (const pawn of state.pawns) {
      if (!pawn || pawn.faction !== 'colony' || pawn.dead) continue;
      const pRec = pawn as unknown as Record<string, unknown>;
      if (isWave40PowerArmorId(pRec.armor)) {
        count += 1;
      }
    }
  }

  return count;
}

function readWave40HelperMechsCount(
  stateRec: Record<string, unknown> | undefined,
  le: Record<string, unknown> | undefined
): number {
  const seenIds = new Set<string>();
  let anonymousCount = 0;

  const collectFull = (arr: unknown) => {
    if (!Array.isArray(arr)) return;
    for (const item of arr) {
      const rec = asRecord(item);
      if (!rec) continue;
      if (rec.active === false) continue;
      const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : '';
      if (id) seenIds.add(id);
      else anonymousCount += 1;
    }
  };

  const collectCompact = (arr: unknown) => {
    if (!Array.isArray(arr)) return;
    for (const item of arr) {
      const rec = asRecord(item);
      if (!rec) continue;
      if (rec.a === 0) continue;
      const id = typeof rec.i === 'string' && rec.i.trim() ? rec.i.trim() : '';
      if (id) seenIds.add(id);
      else anonymousCount += 1;
    }
  };

  const court = asRecord(le?.norlandCourt) ?? asRecord(stateRec?.norlandCourt);
  const compactCourt = asRecord(stateRec?.wave39NorlandCourt);
  const arch = asRecord(le?.architecturalEvolution) ?? asRecord(stateRec?.architecturalEvolution);

  collectFull(court?.helperMechs);
  collectFull(court?.mechs);
  collectCompact(court?.hm);
  collectCompact(compactCourt?.hm);
  collectFull(arch?.helperMechs);
  collectFull(le?.helperMechs);

  return seenIds.size + anonymousCount;
}

function readWave40AnomalyOdyssey(
  state: GameState | null | undefined,
  stateRec: Record<string, unknown> | undefined,
  le: Record<string, unknown> | undefined
): {
  monolithLevel: 0 | 1 | 2 | 3;
  monolithLabel: string;
  gravshipModulesInstalled: number;
  gravshipReady: boolean;
  gravshipInFlight: boolean;
  gravshipLabel: string;
} {
  const ao =
    asRecord(le?.anomalyOdyssey) ??
    asRecord(stateRec?.wave38AnomalyOdyssey) ??
    asRecord(stateRec?.anomalyOdyssey);

  let rawLevel = 0;
  let modulesInstalled = 0;
  let hull = 0;
  let inFlight = false;
  let onCooldown = false;
  const currentDay = typeof state?.day === 'number' && Number.isFinite(state.day) ? state.day : 0;

  if (ao) {
    const monolith = asRecord(ao.monolith);
    if (monolith && typeof monolith.level === 'number' && Number.isFinite(monolith.level)) {
      rawLevel = Math.floor(monolith.level);
    } else if (Array.isArray(ao.m) && typeof ao.m[0] === 'number' && Number.isFinite(ao.m[0])) {
      rawLevel = Math.floor(ao.m[0]);
    }

    const gravship = asRecord(ao.gravship);
    if (gravship) {
      const mods = asRecord(gravship.modules);
      if (mods) {
        for (const key of ['gravcore', 'thrusters', 'chemfuel_tank', 'crew_cabins']) {
          const val = mods[key];
          if (typeof val === 'number' && Number.isFinite(val) && val >= 1) {
            modulesInstalled += 1;
          }
        }
      }
      hull = typeof gravship.hull === 'number' && Number.isFinite(gravship.hull) ? gravship.hull : 0;
      inFlight = Boolean(gravship.activeExpedition);
      const cdDay =
        typeof gravship.cooldownUntilDay === 'number' && Number.isFinite(gravship.cooldownUntilDay)
          ? gravship.cooldownUntilDay
          : 0;
      onCooldown = cdDay > currentDay;
    } else {
      const compactG = asRecord(ao.g);
      if (compactG) {
        if (Array.isArray(compactG.md)) {
          for (let i = 0; i < Math.min(4, compactG.md.length); i += 1) {
            const val = compactG.md[i];
            if (typeof val === 'number' && Number.isFinite(val) && val >= 1) {
              modulesInstalled += 1;
            }
          }
        }
        hull = typeof compactG.h === 'number' && Number.isFinite(compactG.h) ? compactG.h : 0;
        inFlight = Boolean(compactG.ax);
        const cdDay =
          typeof compactG.cd === 'number' && Number.isFinite(compactG.cd) ? compactG.cd : 0;
        onCooldown = cdDay > currentDay;
      }
    }
  }

  const monolithLevel = (Math.max(0, Math.min(3, rawLevel)) as 0 | 1 | 2 | 3);
  const monolithLabel =
    monolithLevel === 3
      ? 'Tier 3 Ascendant'
      : monolithLevel === 2
        ? 'Tier 2 Resonant'
        : monolithLevel === 1
          ? 'Tier 1 Awakening'
          : 'Dormant';

  const gravshipReady = modulesInstalled >= 4 && hull > 0 && !inFlight && !onCooldown;
  const gravshipLabel = inFlight
    ? 'In Flight'
    : gravshipReady
      ? 'Launch Ready'
      : modulesInstalled >= 4 && onCooldown
        ? 'Refueling'
        : modulesInstalled > 0
          ? `${modulesInstalled}/4 Modules`
          : 'Not Built';

  return {
    monolithLevel,
    monolithLabel,
    gravshipModulesInstalled: modulesInstalled,
    gravshipReady,
    gravshipInFlight: inFlight,
    gravshipLabel,
  };
}

/**
 * Pure zero-mutation Wave 40 Civilization Pulse summary for the WatchBar sheet/overlay.
 * Safely reads `livingExpansion` (full or compact save forms) with deterministic fallback
 * and zero dependency on `liveRuntimeBridge`.
 */
export function buildWave40CivPulseViewModel(state: GameState): Wave40CivPulseViewModel {
  const stateRec = asRecord(state);
  const le = asRecord(stateRec?.livingExpansion);

  const era = readWave40ActiveEra(stateRec, le);
  const fed = readWave40Federation(stateRec, le);
  const powerArmorCount = readWave40PowerArmorCount(state, stateRec, le);
  const helperMechsCount = readWave40HelperMechsCount(stateRec, le);
  const ao = readWave40AnomalyOdyssey(state, stateRec, le);

  const forcesLabel = `${powerArmorCount} Armor · ${helperMechsCount} ${helperMechsCount === 1 ? 'Mech' : 'Mechs'}`;
  const endgameLabel = `Monolith: ${ao.monolithLabel} · Gravship: ${ao.gravshipLabel}`;
  const summaryLine = `${era.label} · Federation: ${fed.label} · ${forcesLabel} · ${endgameLabel}`;

  return {
    eraTier: era.tier,
    eraLabel: era.label,
    federationMembersCount: fed.count,
    federationName: fed.name,
    federationLabel: fed.label,
    powerArmorCount,
    helperMechsCount,
    forcesLabel,
    monolithLevel: ao.monolithLevel,
    monolithLabel: ao.monolithLabel,
    gravshipModulesInstalled: ao.gravshipModulesInstalled,
    gravshipModulesRequired: 4,
    gravshipReady: ao.gravshipReady,
    gravshipInFlight: ao.gravshipInFlight,
    gravshipLabel: ao.gravshipLabel,
    endgameLabel,
    summaryLine,
  };
}

export interface Wave49WatchCivGridBadge {
  stage: CivilizationStageNumber;
  totalStages: 7;
  stageLabel: string;
  stageTitle: string;
  overallProgressPct: number;
  nextObjective: string;
  layoutScore: number;
  gridScoreLabel: string;
  avenueCompletionPct: number;
  schoolhouseActive: boolean;
  schoolDeskCount: number;
  schoolhouseLabel: string;
  zeroPointReactorsOperational: number;
  zeroPointPowerW: number;
  zeroPointPowerLabel: string;
  alienMachinesOperational: number;
  bioAlloyWallCount: number;
  solarFlare: boolean;
  summaryLine: string;
}

function formatWatchCommaInt(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  return safe.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function hasValidWatchTileGrid(state: GameState | null | undefined): boolean {
  return Boolean(
    state &&
      Array.isArray(state.tiles) &&
      state.tiles.length > 0 &&
      typeof state.width === 'number' &&
      Number.isFinite(state.width) &&
      state.width > 0 &&
      typeof state.height === 'number' &&
      Number.isFinite(state.height) &&
      state.height > 0 &&
      Array.isArray(state.tiles[0]) &&
      state.tiles[0].length > 0
  );
}

/**
 * Pure zero-mutation Wave 49 compact Civilization Mission, Master City Grid,
 * Indoor Schoolhouse, and Zero-Point Power badge selector for the expanded
 * WatchBar Civilization Pulse overlay sheet. Zero liveRuntimeBridge imports.
 */
export function buildWave49WatchCivGridBadge(state: GameState): Wave49WatchCivGridBadge {
  const validGrid = hasValidWatchTileGrid(state);
  const validMission = Boolean(
    validGrid &&
      Array.isArray(state?.pawns) &&
      state?.resources &&
      state?.research?.unlocked
  );

  const mission = validMission
    ? evaluateCivilizationMission(state)
    : {
        stage: 1 as CivilizationStageNumber,
        stageTitle: CIVILIZATION_STAGES[0].title,
        overallProgressPct: 0,
        nextObjective: 'Build enclosed shelter walls and beds for every colonist.',
      };

  const masterplan = validGrid
    ? getCityMasterplanReport(state)
    : {
        layoutScore: 0,
        avenueCompletionPct: 0,
        specializedRooms: {
          residential: 0,
          workshop: 0,
          storage: 0,
          schoolhouse: 0,
          civic: 0,
          xeno: 0,
          total: 0,
        },
      };

  const alienGrid = validGrid
    ? getAlienPhysicalGridSummary(state)
    : {
        schoolDesk: { built: 0, operational: 0, broken: 0 },
        zeroPointGen: { built: 0, operational: 0, broken: 0 },
        zeroPointPowerW: 0,
        totalAlienMachinesOperational: 0,
        bioAlloyWallCount: 0,
        solarFlare: false,
      };

  const stageLabel = `Stage ${mission.stage}/7`;
  const gridScoreLabel = `Grid ${masterplan.layoutScore}/100`;
  const schoolhouseActive =
    masterplan.specializedRooms.schoolhouse > 0 && alienGrid.schoolDesk.operational > 0;
  const schoolhouseLabel = schoolhouseActive ? 'Schoolhouse Active' : 'Schoolhouse Pending';
  const zeroPointPowerLabel = alienGrid.solarFlare && alienGrid.zeroPointGen.built > 0
    ? 'Solar Flare 0W'
    : alienGrid.zeroPointPowerW > 0
      ? `+${formatWatchCommaInt(alienGrid.zeroPointPowerW)}W Zero-Point`
      : '0W Zero-Point';

  const summaryLine = `${stageLabel} · ${gridScoreLabel} · ${schoolhouseLabel} · ${zeroPointPowerLabel}`;

  return {
    stage: mission.stage,
    totalStages: 7,
    stageLabel,
    stageTitle: mission.stageTitle,
    overallProgressPct: mission.overallProgressPct,
    nextObjective: mission.nextObjective,
    layoutScore: masterplan.layoutScore,
    gridScoreLabel,
    avenueCompletionPct: masterplan.avenueCompletionPct,
    schoolhouseActive,
    schoolDeskCount: alienGrid.schoolDesk.operational,
    schoolhouseLabel,
    zeroPointReactorsOperational: alienGrid.zeroPointGen.operational,
    zeroPointPowerW: alienGrid.zeroPointPowerW,
    zeroPointPowerLabel,
    alienMachinesOperational: alienGrid.totalAlienMachinesOperational,
    bioAlloyWallCount: alienGrid.bioAlloyWallCount,
    solarFlare: alienGrid.solarFlare,
    summaryLine,
  };
}

export type Wave54WatchUrgentAlertKind =
  | 'crusade_ultimatum'
  | 'daughter_colony_raid'
  | 'frontier_raid'
  | null;

export interface Wave54WatchBarMobileAudit {
  worldNumber: number;
  isExoplanet: boolean;
  planetName: string;
  activeWorldLabel: string;
  activeFestivalName: string | null;
  activeFestivalLabel: string | null;
  urgentAlertKind: Wave54WatchUrgentAlertKind;
  urgentAlertLabel: string | null;
  gridScore: number;
  schoolhouseActive: boolean;
  powerHeadroomW: number;
  powerGeneratedW: number;
  powerDemandW: number;
  solarFlare: boolean;
  gridHealthLabel: string;
  statusSummaryLine: string;
}

const WAVE54_TAVERN_FESTIVAL_LABELS: Readonly<Record<string, string>> = Object.freeze({
  harvest_feast: 'Harvest Feast',
  victory_toast: 'Victory Toast',
  winter_hearth: 'Winter Hearth',
  founding_day: 'Founding Day',
});

function sanitizeWave54PlainText(raw: unknown, fallback: string, maxLen = 40): string {
  if (typeof raw !== 'string') return fallback;
  const spaced = raw.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  if (!spaced) return fallback;
  const clean = adviserModule.sanitizeCouncilText(spaced, maxLen);
  return clean || fallback;
}

function decodeWave54OffworldReadOnly(
  stateRec: Record<string, unknown> | undefined,
  le: Record<string, unknown> | undefined
): OffworldMigrationState | null {
  const raw = le?.offworld ?? stateRec?.wave50Offworld;
  if (!raw) return null;
  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    return deserializeOffworldMigration(raw);
  }
  const obj = asRecord(raw);
  if (!obj) return null;
  if ('p' in obj && obj.p !== undefined) {
    if (typeof obj.p === 'string') return deserializeOffworldMigration(obj.p);
    if (asRecord(obj.p)) return deserializeOffworldMigration(JSON.stringify(obj.p));
  }
  if (Array.isArray(obj.dc) && Array.isArray(obj.st)) {
    return deserializeOffworldMigration(JSON.stringify(obj));
  }
  if (
    typeof obj.worldNumber === 'number' ||
    Array.isArray(obj.daughterColonies) ||
    typeof obj.currentPlanetName === 'string'
  ) {
    return obj as unknown as OffworldMigrationState;
  }
  return null;
}

function decodeWave54TownMemoirsReadOnly(
  stateRec: Record<string, unknown> | undefined,
  le: Record<string, unknown> | undefined
): LivingTownMemoirsState | null {
  const raw = le?.townMemoirs ?? stateRec?.wave53TownMemoirs;
  if (!raw) return null;
  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    return deserializeLivingTownMemoirs(raw);
  }
  const obj = asRecord(raw);
  if (!obj) return null;
  if ('p' in obj && obj.p !== undefined) {
    if (typeof obj.p === 'string') return deserializeLivingTownMemoirs(obj.p);
    if (asRecord(obj.p)) return deserializeLivingTownMemoirs(JSON.stringify(obj.p));
  }
  if (Array.isArray(obj.st) && ('af' in obj || Array.isArray(obj.lm))) {
    return deserializeLivingTownMemoirs(JSON.stringify(obj));
  }
  if ('activeFestival' in obj || Array.isArray(obj.livingMemoirs)) {
    return obj as unknown as LivingTownMemoirsState;
  }
  return null;
}

function decodeWave54RivalGeopoliticsReadOnly(
  stateRec: Record<string, unknown> | undefined,
  le: Record<string, unknown> | undefined
): RivalGeopoliticsState | null {
  const raw = le?.rivalGeopolitics ?? stateRec?.wave53RivalGeopolitics;
  if (!raw) return null;
  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    return deserializeRivalGeopolitics(raw);
  }
  const obj = asRecord(raw);
  if (!obj) return null;
  if ('p' in obj && obj.p !== undefined) {
    if (typeof obj.p === 'string') return deserializeRivalGeopolitics(obj.p);
    if (asRecord(obj.p)) return deserializeRivalGeopolitics(JSON.stringify(obj.p));
  }
  if (Array.isArray(obj.e) && Array.isArray(obj.st)) {
    return deserializeRivalGeopolitics(JSON.stringify(obj));
  }
  if (
    Array.isArray(obj.activeUltimatums) ||
    Array.isArray(obj.activeRaidAlerts) ||
    Array.isArray(obj.empires)
  ) {
    return obj as unknown as RivalGeopoliticsState;
  }
  return null;
}

function resolveWave54ExoplanetDisplayName(rawId: unknown, rawName: unknown): string {
  if (typeof rawName === 'string' && rawName.trim()) {
    return sanitizeWave54PlainText(rawName, 'Exoplanet', 26);
  }
  if (typeof rawId === 'string') {
    const key = rawId.trim().toLowerCase() as ExoplanetId;
    if (EXOPLANET_CATALOG[key]) return EXOPLANET_CATALOG[key].name;
  }
  return 'Frontier Exoplanet';
}

/**
 * Pure zero-mutation Wave 54 1-glance civilization status selector for WatchBar.
 * Surfaces active world (World #1 vs Exoplanet #2+), live Seasonal Festival,
 * urgent geopolitical/raid alerts (Crusade Ultimatum / Daughter Colony Raid / Frontier Raid),
 * and City Grid + Schoolhouse + Power headroom health in 100% plain English.
 */
export function buildWave54WatchBarMobileAudit(state: GameState): Wave54WatchBarMobileAudit {
  const currentDay =
    typeof state?.day === 'number' && Number.isFinite(state.day)
      ? Math.max(1, Math.floor(state.day))
      : 1;
  const stateRec = asRecord(state);
  const le = asRecord(stateRec?.livingExpansion);

  // 1. Active World (World #1 Homeworld vs Exoplanet #2+)
  const offworld = decodeWave54OffworldReadOnly(stateRec, le);
  const activeExo = asRecord(le?.activeExoplanet);
  let worldNumber = 1;
  let planetName = DEFAULT_HOME_PLANET_NAME;

  if (activeExo) {
    const rawNum =
      typeof activeExo.worldNumber === 'number' && Number.isFinite(activeExo.worldNumber)
        ? Math.floor(activeExo.worldNumber)
        : 0;
    if (rawNum >= 2) {
      worldNumber = Math.min(999, rawNum);
      planetName = resolveWave54ExoplanetDisplayName(activeExo.id, activeExo.name);
    }
  }
  if (worldNumber < 2 && offworld && typeof offworld.worldNumber === 'number' && offworld.worldNumber >= 2) {
    worldNumber = Math.min(999, Math.floor(offworld.worldNumber));
    planetName = resolveWave54ExoplanetDisplayName(
      offworld.currentExoplanetId,
      offworld.currentPlanetName
    );
  }
  const isExoplanet = worldNumber >= 2;
  const activeWorldLabel = isExoplanet
    ? `Exoplanet #${worldNumber} · ${planetName}`
    : 'World #1 · Homeworld';

  // 2. Live Seasonal Festival / Town Ceremony (Wave 52/53 Town Memoirs + Wave 13 Tavern Festivals)
  let activeFestivalName: string | null = null;
  const townMemoirs = decodeWave54TownMemoirsReadOnly(stateRec, le);
  const liveTownFest = townMemoirs?.activeFestival;
  if (
    liveTownFest &&
    typeof liveTownFest.endsOnDay === 'number' &&
    liveTownFest.endsOnDay >= currentDay
  ) {
    const catalogSpec = TOWN_FESTIVAL_CATALOG[liveTownFest.id];
    activeFestivalName = sanitizeWave54PlainText(
      liveTownFest.name || catalogSpec?.name,
      'Seasonal Festival',
      32
    );
  }
  if (!activeFestivalName) {
    const civicRec = asRecord(stateRec?.civicPolitics16);
    const festHistory = Array.isArray(civicRec?.festivalHistory)
      ? (civicRec.festivalHistory as Array<Record<string, unknown>>)
      : [];
    for (let i = festHistory.length - 1; i >= 0; i -= 1) {
      const entry = asRecord(festHistory[i]);
      if (!entry) continue;
      const entryDay = typeof entry.day === 'number' && Number.isFinite(entry.day) ? Math.floor(entry.day) : 0;
      const endsOnDay =
        typeof entry.endsOnDay === 'number' && Number.isFinite(entry.endsOnDay)
          ? Math.floor(entry.endsOnDay)
          : entryDay;
      if (entry.active === true || (entryDay > 0 && currentDay >= entryDay && currentDay <= endsOnDay)) {
        const rawKind = typeof entry.kind === 'string' ? entry.kind.trim().toLowerCase() : '';
        const mapped = WAVE54_TAVERN_FESTIVAL_LABELS[rawKind];
        activeFestivalName = sanitizeWave54PlainText(
          mapped || (typeof entry.title === 'string' ? entry.title : rawKind),
          'Colony Festival',
          32
        );
        break;
      }
    }
  }
  const activeFestivalLabel = activeFestivalName ? `Festival Live · ${activeFestivalName}` : null;

  // 3. Urgent Alert (Priority: Crusade Ultimatum -> Daughter Colony Raid -> Frontier Raid)
  let urgentAlertKind: Wave54WatchUrgentAlertKind = null;
  let urgentAlertLabel: string | null = null;

  const geo = decodeWave54RivalGeopoliticsReadOnly(stateRec, le);
  if (geo) {
    const activeUltimatums = Array.isArray(geo.activeUltimatums) ? geo.activeUltimatums : [];
    const activeCrusadeRaids = Array.isArray(geo.activeRaidAlerts) ? geo.activeRaidAlerts : [];
    if (activeUltimatums.length > 0) {
      const sorted = [...activeUltimatums].sort((a, b) => (a.deadlineDay ?? 999) - (b.deadlineDay ?? 999));
      const top = sorted[0];
      const empireSpec = top.empireId ? RIVAL_EMPIRE_CATALOG[top.empireId] : undefined;
      const empireName = sanitizeWave54PlainText(
        top.empireName || empireSpec?.name,
        'Rival Empire',
        26
      );
      const daysLeft = Math.max(0, Math.floor((top.deadlineDay ?? currentDay) - currentDay));
      const timerText = daysLeft === 0 ? 'Due Today' : `${daysLeft}d left`;
      urgentAlertKind = 'crusade_ultimatum';
      urgentAlertLabel = `Crusade Ultimatum · ${empireName} (${timerText})`;
    } else if (activeCrusadeRaids.length > 0) {
      const topRaid = activeCrusadeRaids[0];
      const empireSpec = topRaid.empireId ? RIVAL_EMPIRE_CATALOG[topRaid.empireId] : undefined;
      const empireName = sanitizeWave54PlainText(
        topRaid.empireName || empireSpec?.name,
        'Rival Empire',
        26
      );
      urgentAlertKind = 'crusade_ultimatum';
      urgentAlertLabel = `Crusade Ultimatum · ${empireName} Marching`;
    }
  }

  if (!urgentAlertKind && offworld && Array.isArray(offworld.daughterColonies)) {
    const raidedOutposts = offworld.daughterColonies.filter(
      (c) => Boolean(c && (c.activeRaid || c.status === 'under_raid'))
    );
    if (raidedOutposts.length > 0) {
      urgentAlertKind = 'daughter_colony_raid';
      if (raidedOutposts.length === 1) {
        const name = sanitizeWave54PlainText(raidedOutposts[0].name, 'Daughter Outpost', 24);
        urgentAlertLabel = `Daughter Colony Raid · ${name}`;
      } else {
        urgentAlertLabel = `Daughter Colony Raid · ${raidedOutposts.length} Outposts`;
      }
    }
  }

  if (!urgentAlertKind) {
    const pawns = Array.isArray(state?.pawns) ? state.pawns : [];
    const activeRaiders = pawns.filter(
      (p) => p && p.faction === 'raider' && !p.dead && !p.downed && !p.fleeing && isAtCamp(p)
    ).length;
    const siegeRec = asRecord(le?.strategicSiege);
    const siegeRaid = asRecord(siegeRec?.activeRaid);
    const siegeActive = Boolean(
      siegeRaid &&
        siegeRaid.phase !== 'repelled' &&
        typeof siegeRaid.raidersAlive === 'number' &&
        siegeRaid.raidersAlive > 0
    );
    if (activeRaiders > 0) {
      urgentAlertKind = 'frontier_raid';
      urgentAlertLabel = `Frontier Raid · ${activeRaiders} ${activeRaiders === 1 ? 'Raider' : 'Raiders'} at Camp`;
    } else if (state?.pendingRaidNegotiation) {
      urgentAlertKind = 'frontier_raid';
      urgentAlertLabel = 'Frontier Raid · Parley Pending';
    } else if (state?.defense || siegeActive) {
      urgentAlertKind = 'frontier_raid';
      urgentAlertLabel = 'Frontier Raid · Perimeter Alert';
    }
  }

  // 4. Grid Health (City Grid Score + Schoolhouse + Net Power Headroom)
  const gridBadge = buildWave49WatchCivGridBadge(state);
  const validGrid = hasValidWatchTileGrid(state);
  const powerSnap = validGrid
    ? getColonyPower(state)
    : { generated: 0, demand: 0, powered: false, storedWh: 0, maxWh: 0 };
  const powerGeneratedW = Number.isFinite(powerSnap.generated) ? Math.round(powerSnap.generated) : 0;
  const powerDemandW = Number.isFinite(powerSnap.demand) ? Math.round(powerSnap.demand) : 0;
  const powerHeadroomW = gridBadge.solarFlare ? 0 : powerGeneratedW - powerDemandW;

  const schoolTag = gridBadge.schoolhouseActive ? 'School Active' : 'School Pending';
  const powerTag = gridBadge.solarFlare
    ? 'Solar Flare 0W'
    : powerHeadroomW > 0
      ? `+${formatWatchCommaInt(powerHeadroomW)}W`
      : powerHeadroomW < 0
        ? `-${formatWatchCommaInt(Math.abs(powerHeadroomW))}W Deficit`
        : '0W Net';
  const gridHealthLabel = `Grid ${gridBadge.layoutScore}/100 · ${schoolTag} · ${powerTag}`;

  const summaryParts = [
    activeWorldLabel,
    activeFestivalLabel,
    urgentAlertLabel,
    gridHealthLabel,
  ].filter((part): part is string => Boolean(part));

  return {
    worldNumber,
    isExoplanet,
    planetName,
    activeWorldLabel,
    activeFestivalName,
    activeFestivalLabel,
    urgentAlertKind,
    urgentAlertLabel,
    gridScore: gridBadge.layoutScore,
    schoolhouseActive: gridBadge.schoolhouseActive,
    powerHeadroomW,
    powerGeneratedW,
    powerDemandW,
    solarFlare: gridBadge.solarFlare,
    gridHealthLabel,
    statusSummaryLine: summaryParts.join(' · '),
  };
}

interface WatchBarProps {
  state: GameState;
  follow: string | null;
  onFollow: (id: string | null) => void;
  onExit: () => void;
  onStories?: () => void;
  onOpenStorylet?: () => void;
  onOpenMortalChoice?: () => void;
  onOpenLiveDrama?: () => void;
  onOpenTrade?: () => void;
  onSpeed: (speed: 0 | 1 | 2 | 3 | 5) => void;
  onPlans: (target?: PlanTarget) => void;
  onBeginHandsFree: (keepAwake:boolean, tribute:boolean) => void;
  onTakeOver: (scope:'task'|'colony',projectId?:string) => void;
  initialAiMindOpen?: boolean;
}

const silentCaptions = new WeakSet<GameState>();

function useScene(state: GameState) {
  const [scene,setScene] = useState<Scene>({group:''});
  useLayoutEffect(()=>{
    const director = new WatchDirector(state);
    let last = performance.now();
    function sample() {
      const now = performance.now();
      const elapsed = Math.min(.5,(now-last)/1000);
      last = now;
      if (document.hidden || !state.speed && visibleScenes.has(state)) return;
      const frame = director.tick(state,elapsed,watchProject(state));
      if (visibleScenes.get(state) !== frame) {
        visibleScenes.set(state,frame);
        setScene(frame);
      }
    }
    sample();
    const loop = window.setInterval(sample,165);
    return () => {
      clearInterval(loop);
      visibleScenes.delete(state);
    };
  },[state]);
  return scene;
}

export function WatchBar({ state, follow, onFollow, onExit, onStories, onOpenStorylet, onOpenMortalChoice, onOpenLiveDrama, onOpenTrade, onSpeed, onPlans, onTakeOver, onBeginHandsFree, initialAiMindOpen = false }: WatchBarProps) {
  const plan = watchProject(state);
  const scene = useScene(state);
  const [captions,setCaptions] = useState(()=>!silentCaptions.has(state));
  const [panel,setPanel] = useState<Panel>();
  const [aiMindOpen, setAiMindOpen] = useState(Boolean(initialAiMindOpen));
  const [gatesVersion, setGatesVersion] = useState(0);
  const resume = useRef<GameState['speed']>(0);
  useEffect(() => {
    if (!aiMindOpen || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAiMindOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [aiMindOpen]);
  const active = handsFreeActive(state);
  const crew = state.pawns.filter(crewHere);
  const projectView = follow === 'project';
  const pinned = follow?.startsWith('place:');
  const paused = state.speed === 0;
  // This is a display preference only. Releasing a lock never starts the
  // clock, renews authority or changes the device's sleep settings.
  const [wakeUnavailable,setWakeUnavailable]=useState(false);
  const keepAwake=active && !paused && !!state.living?.keepAwake;
  useEffect(()=>{
    if (!keepAwake || document.hidden || !navigator.wakeLock) return;
    let live=true;
    let lock:WakeLockSentinel|undefined;
    const lost=()=>{if(live && !document.hidden)setWakeUnavailable(true)};
    navigator.wakeLock.request('screen').then(token=>{
      if(!live || document.hidden) { void token.release().catch(()=>{}); return; }
      lock=token;
      setWakeUnavailable(token.released);
      token.addEventListener('release',lost);
    }).catch(lost);
    const stop=()=>{
      if (!live) return;
      live=false;
      lock?.removeEventListener('release',lost);
      if(lock && !lock.released)void lock.release().catch(()=>{});
    };
    const hide=()=>{if(document.hidden)stop()};
    document.addEventListener('visibilitychange',hide);
    return ()=>{
      document.removeEventListener('visibilitychange',hide);
      stop();
    };
  },[keepAwake,state]);
  const background = paused && state.pauseReason === 'background';
  const hour = Math.floor(state.hour);
  const minute = Math.floor((state.hour - hour) * 60);
  const followed = crew.find(p => p.id === follow);
  const worker = plan && crew.find(p => isProjectJob(p,plan));
  const moderator = present(state,scene.focus);
  const actor = followed ?? (projectView && plan ? worker ?? present(state,plan.proposerId) : moderator);
  const event = (active||scene.event?.id.startsWith('news-')) && !projectView && !pinned && (!followed || scene.event?.actor===follow) && !background ?
    scene.event : undefined;
  const actionable = state.autonomy?.projects.filter(p=>['proposed','blocked','gathering','building'].includes(p.status));
  const task = actionable?.find(p=>p.id===event?.plan) ??
    actionable?.find(p=>actor && isProjectJob(actor,p)) ?? actionable?.[0];
  const unavailable = follow && !followed && !projectView && !pinned && follow !== 'director';
  const current = watchMessage(state,followed?.id ?? (projectView ? 'project' : null),plan);
  // Manual Follow still delivers the completion receipt for the project
  // that brought the player here, without hiding live worker activity.
  const routine = active && !projectView || (!plan || !!followed) && !current.target?.result;
  const tracked = ['research','eat'];
  const changing = actor && (tracked.includes(actor.job.type) || tracked.includes(scene.observation?.job ?? ''));
  const observation = !followed && !projectView && active && !changing ? scene.observation : undefined;
  const activity = actor?.downed ? 'Downed' : observation?.label || actor && watchObservation(state,actor);
  const line = event?.text || (background ? 'Paused while away. Tap play to resume.' :
    !active && current.urgent ? current.text :
    routine && activity ? activity : current.text);
  const target = !event && !routine && !background ? current.target : undefined;
  const heading = actor?.name ?? 'Colony';
  const subject = actor?.id ?? '';
  const prompt: Panel = {kind:'why',actor,event};
  const read = {target,prompt,story:event?.id.startsWith('news-')};
  const pressed = useRef<typeof read|null>(null);

  // Only release a pause that this sheet acquired. Hiding the tab transfers
  // that responsibility to the player, even with a permission prompt open.
  const openPanel = (next: Panel) => {
    if (!panel && state.speed) {
      resume.current = state.speed;
      onSpeed(0);
    }
    setPanel(next);
  };
  const close = () => {
    setPanel(undefined);
    if (resume.current && state.speed===0 && state.pauseReason==='manual' && !document.hidden &&
        !state.gameOver && !state.victory) onSpeed(resume.current);
    resume.current = 0;
  };
  useEffect(()=>{
    const hidden = () => {if (document.hidden) resume.current = 0;};
    document.addEventListener('visibilitychange',hidden);
    return ()=>document.removeEventListener('visibilitychange',hidden);
  },[]);
  useLayoutEffect(()=>{
    if (!follow?.startsWith('inspect:')) return;
    const pawn = present(state,follow.slice(8));
    onFollow(pawn?.id ?? null);
    if (pawn) openPanel({kind:'why',actor:pawn,event:event?.actor===pawn.id ? event : undefined});
  },[follow]);
  const openMessage = () => {
    const message = pressed.current ?? read;
    pressed.current = null;
    if(message.story&&onStories)onStories();
    else if (message.target) onPlans(message.target);
    else openPanel(message.prompt.actor ? message.prompt : {kind:'transcript'});
  };
  const activate = (requested:boolean, tribute:boolean) => {
    close();
    if (handsFreeAvailable(state)) onBeginHandsFree(requested,tribute);
  };
  const take = (scope:'task'|'colony',id?:string) => {
    resume.current = 0;
    setPanel(undefined);
    onTakeOver(scope,id);
  };
  const resumeLabel = pinned || !follow || unavailable;
  const followLabel = watchFollowLabel(follow, followed?.name, projectView);
  const clock = String(hour%24).padStart(2,'0')+':'+String(minute).padStart(2,'0');
  const limit = state.resources.meal < 1 && state.resources.raw_food < 1;
  const spotlightBucket = Math.floor(state.gameTime / 4);
  const phoneTraceKey = phoneLink(state)?.trace?.plan ?? phoneLink(state)?.trace?.job ?? '';
  const activeStoryletId = state.storyletDirector18?.activeStorylet?.id ?? '';
  const activeMortalId =
    state.tacticalMedicine17?.mortalChoices?.find((m) => m.status === 'pending')?.id ?? '';
  const directivesSnapshot = adviserModule.getCivDirectives(state);
  const activeMayorKey =
    state.mayorId ??
    state.pawns.find((p) => p.faction === 'colony' && !p.dead && p.isMayor)?.id ??
    '';
  const activeDecreeKey = `${directivesSnapshot?.lastLeaderSpeech ?? ''}|${directivesSnapshot?.strategicNote ?? ''}|${directivesSnapshot?.districtFocus ?? ''}`;
  const tradePulseKey = `${state.regionalMarket?.eventId ?? ''}|${state.artisanContracts?.length ?? 0}|${Boolean(state.pendingRaidNegotiation)}|${Boolean(state.defense)}`;
  const viewModel = useMemo(
    () => buildWatchBarViewModel(state),
    // Refresh immediately on crises, events, storylets, market/contracts, or council decisions; rotate calm cues cleanly on 4s cadence
    [
      state,
      state.day,
      spotlightBucket,
      scene.threat,
      scene.focus,
      scene.event?.id,
      state.alerts.length,
      state.pendingEvent?.id,
      state.living?.serial,
      limit,
      phoneTraceKey,
      activeStoryletId,
      activeMortalId,
      tradePulseKey,
    ]
  );
  const spotlight = viewModel.spotlight;
  const councilTicker = viewModel.councilTicker;
  const districts = viewModel.districts;
  const tradePulse = viewModel.tradePulse;
  const pendingStorylet = viewModel.pendingStorylet;
  const pendingMortalChoice = viewModel.pendingMortalChoice;
  const autopilotActive = active || Boolean(state.autopilot?.enabled);
  const villageHud = useMemo(
    () => buildWatchVillageHudSummary(state),
    [
      state,
      state.day,
      spotlightBucket,
      state.autopilot?.enabled,
      state.autopilot?.invite,
      state.mayorId,
      activeMayorKey,
      activeDecreeKey,
      state.pawns.length,
      state.living?.serial,
      gatesVersion,
    ]
  );
  const leaderPillText = formatWatchLeaderPillText(villageHud);
  const showRaidScales = hasActiveRaidForBattleScales(state);
  const liveExpansionRaw = (state as unknown as Record<string, unknown>).livingExpansion as Record<string, unknown> | undefined;
  const liveMindRaw = (liveExpansionRaw?.aiMind ?? liveExpansionRaw?.aiMindStream) as { nextId?: number } | string | undefined;
  const liveMindTickKey = typeof liveMindRaw === 'string' ? liveMindRaw.length : (liveMindRaw?.nextId ?? 0);
  const aiMindHud = useMemo(
    () => (aiMindOpen ? buildWatchAiMindHudViewModel(state) : null),
    [aiMindOpen, state, state.day, spotlightBucket, state.living?.serial, phoneTraceKey, liveMindTickKey]
  );
  const civPulse = useMemo(
    () => (aiMindOpen ? buildWave40CivPulseViewModel(state) : null),
    [aiMindOpen, state, state.day, spotlightBucket, liveMindTickKey]
  );
  const civGridBadge = useMemo(
    () => (aiMindOpen ? buildWave49WatchCivGridBadge(state) : null),
    [aiMindOpen, state, state.day, spotlightBucket, state.gridVersion, liveMindTickKey]
  );
  const mobileAudit = useMemo(
    () => (aiMindOpen ? buildWave54WatchBarMobileAudit(state) : null),
    [
      aiMindOpen,
      state,
      state.day,
      spotlightBucket,
      state.gridVersion,
      state.alerts.length,
      state.pawns.length,
      liveMindTickKey,
    ]
  );
  const showPulseStrip =
    true ||
    autopilotActive ||
    villageHud.physicalInnGuests.length > 0 ||
    Boolean(leaderPillText) ||
    Boolean(tradePulse) ||
    districts.length > 0 ||
    Boolean(pendingStorylet) ||
    Boolean(pendingMortalChoice);
  const spotlightTone =
    spotlight?.severity === 'danger'
      ? 'bg-[#351e19]/95 border-[#E56358]/65 text-[#FFE0DA]'
      : spotlight?.severity === 'warn'
        ? 'bg-[#2a2216]/95 border-[#F1A543]/55 text-[#FDE5BF]'
        : spotlight?.severity === 'good'
          ? 'bg-[#162724]/92 border-[#71BD88]/45 text-[#E5F7EC]'
          : 'bg-[#132026]/92 border-[#65B5CE]/40 text-[#E6F2F5]';
  const spotlightBadgeTone =
    spotlight?.severity === 'danger'
      ? 'bg-[#E56358]/25 text-[#FFB4AC] border-[#E56358]/50'
      : spotlight?.severity === 'warn'
        ? 'bg-[#F1A543]/20 text-[#FFD08A] border-[#F1A543]/45'
        : spotlight?.severity === 'good'
          ? 'bg-[#71BD88]/20 text-[#9CE3B2] border-[#71BD88]/45'
          : 'bg-[#65B5CE]/20 text-[#98DBEC] border-[#65B5CE]/45';
  const councilBadgeTone =
    councilTicker?.status === 'rejected'
      ? 'bg-[#F1A543]/20 text-[#FFD08A] border-[#F1A543]/45'
      : councilTicker?.status === 'fallback'
        ? 'bg-[#65B5CE]/20 text-[#98DBEC] border-[#65B5CE]/45'
        : 'bg-[#71BD88]/20 text-[#9CE3B2] border-[#71BD88]/45';
  return <section aria-label="Watch mode" data-testid="watch-mode"
    data-event-id={captions && !panel ? event?.id ?? '' : ''} data-focus={subject} data-camera={follow || 'fixed'}
    data-mandate={active ? 'hands-free' : state.autonomy?.policy.mode ?? 'manual'}
    className="rp-watch rw-watch">
    <div className="rw-bar rw-nav">
      <button onClick={onExit} aria-label="Exit Watch" title="Exit Watch" className="min-h-[44px] min-w-[44px]"><ArrowLeft size={20}/></button>
      <div className="rw-clock"><span>Day {state.day}</span><b>{clock}</b></div>
      {handsFreeAvailable(state) && <button aria-label="Hands-free" title="Hands-free" aria-pressed={active}
        className="rw-mandate min-h-[44px]" data-testid="watch-mandate" onClick={()=>openPanel({kind:'mandate'})}>
        <span>Hands-<wbr/>free</span>{active && <small><Radio size={13}/> On</small>}
      </button>}
      <button onClick={()=>onSpeed(paused ? state.lastActiveSpeed ?? 1 : 0)}
        aria-label={paused ? 'Play simulation' : 'Pause simulation'}
        title={'Day '+state.day+' · '+clock}
        className={'rw-pause min-h-[44px] '+(paused ? 'rim-btn-brass' : 'rim-btn-steel')}>
        <span>{paused ? <Play size={17} fill="currentColor"/> : <Pause size={17} fill="currentColor"/>}
          <span className="rw-compact-time">D{state.day}</span></span>
        <b className="rw-compact-time">{clock}</b>
      </button>
      {([1,2,3,5] as const).map(speed=><button key={speed} aria-pressed={state.speed===speed}
        className="min-h-[44px] min-w-[44px]"
        onClick={()=>onSpeed(speed)} aria-label={'Set speed '+speed+'x'}>{speed}×</button>)}
    </div>
    {showRaidScales && (
      <BattleScalesBar state={state} compact className="mt-1.5" />
    )}
    {spotlight && (
      <button
        type="button"
        data-testid="watch-scene-spotlight"
        data-spotlight-severity={spotlight.severity}
        role={spotlight.severity === 'danger' ? 'status' : undefined}
        onClick={() => {
          if (spotlight.followTarget) onFollow(spotlight.followTarget);
          else openPanel({ kind: 'transcript' });
        }}
        aria-label={`Live scene spotlight: ${spotlight.badge}. ${spotlight.headline}. ${spotlight.subline}`}
        className={`mt-1.5 w-[min(100%,440px)] min-h-[44px] min-w-0 px-2.5 py-1.5 rounded-2xl border shadow-md pointer-events-auto flex items-center justify-between gap-2 text-left transition ${spotlightTone}`}
      >
        <span className="flex items-center gap-2 min-w-0 flex-1">
          <span className={`shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wide ${spotlightBadgeTone}`}>
            {spotlight.severity === 'danger' ? <AlertTriangle size={11} /> : <Sparkles size={11} />}
            {spotlight.badge}
          </span>
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block text-xs font-bold truncate">{spotlight.headline}</span>
            <span className="block text-[11px] opacity-85 truncate">{spotlight.subline}</span>
          </span>
        </span>
        <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold opacity-90">
          {spotlight.suppressedCount > 0 && spotlight.severity === 'danger' && (
            <span className="px-1.5 py-0.5 rounded-full bg-black/30 text-[10px] rf-nums">
              +{spotlight.suppressedCount}
            </span>
          )}
          <Crosshair size={14} aria-hidden />
        </span>
      </button>
    )}
    {showPulseStrip && (
      <div
        data-testid="watch-district-pulse"
        className="rf-watch-pulse-strip mt-1.5 w-[min(100%,440px)] sm:w-full sm:max-w-[calc(100vw-24px)] min-w-0 pointer-events-auto flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5"
      >
        {pendingMortalChoice && (
          <button
            type="button"
            data-testid="watch-mortal-pill"
            onClick={() => onOpenMortalChoice?.()}
            aria-label={`Mortal Choice awaiting for ${pendingMortalChoice.pawnName}`}
            className="shrink-0 whitespace-nowrap min-h-[44px] min-w-0 px-2.5 rounded-full bg-[#3A1718]/95 border border-[#E56358]/75 text-[#FFB4AC] text-xs font-extrabold shadow-md flex items-center gap-1.5 transition hover:bg-[#491D1F]"
          >
            <Skull size={14} className="shrink-0" />
            <span className="max-w-[175px] truncate sm:max-w-[260px]">Mortal Choice · {pendingMortalChoice.pawnName}</span>
          </button>
        )}
        {pendingStorylet && (
          <button
            type="button"
            data-testid="watch-storylet-pill"
            onClick={() => onOpenStorylet?.()}
            aria-label={`Storylet awaiting decision: ${pendingStorylet.title}`}
            className="shrink-0 whitespace-nowrap min-h-[44px] min-w-0 px-2.5 rounded-full bg-[#2E2314]/95 border border-[#E8AD55]/75 text-[#FFD28A] text-xs font-bold shadow-md flex items-center gap-1.5 transition hover:bg-[#3B2D19]"
          >
            <BookOpen size={14} className="shrink-0" />
            <span className="max-w-[160px] truncate sm:max-w-[240px]">{pendingStorylet.title}</span>
          </button>
        )}
        <button
          type="button"
          data-testid="watchbar-ai-mind-btn"
          aria-expanded={aiMindOpen}
          aria-pressed={aiMindOpen}
          onClick={() => setAiMindOpen((prev) => !prev)}
          aria-label={aiMindOpen ? 'Close Live AI Mind and Inter-AI Chat' : 'Open Live AI Mind and Inter-AI Chat'}
          title="Read live AI thoughts, ranked options, and Inter-AI council chat"
          className={`shrink-0 whitespace-nowrap min-h-[44px] px-2.5 rounded-full border text-[11px] font-bold shadow-sm flex items-center gap-1.5 transition disabled:text-slate-400 ${
            aiMindOpen
              ? 'bg-emerald-950/95 border-emerald-400/75 text-emerald-100'
              : 'bg-[#122624]/94 border-emerald-400/55 text-emerald-200 hover:border-emerald-300'
          }`}
        >
          <Brain size={13} className="text-emerald-300 shrink-0" aria-hidden />
          <span>AI Mind</span>
        </button>
        {autopilotActive && (
          <button
            type="button"
            data-testid="watch-gates-toggle"
            aria-pressed={villageHud.gatesOpen}
            aria-label={
              villageHud.gatesOpen
                ? 'Gates Open: welcoming safe lone wanderers. Tap to close gates.'
                : 'Gates Closed: wanderers wait for approval. Tap to open gates.'
            }
            title={
              villageHud.gatesOpen
                ? 'Open Gates: welcome safe lone wanderers when spare bed & meals allow'
                : 'Closed Gates: tap to welcome safe lone wanderers'
            }
            onClick={() => {
              toggleWatchAutopilotGates(state);
              setGatesVersion((v) => v + 1);
            }}
            className={`shrink-0 whitespace-nowrap min-h-[44px] px-2.5 rounded-full border text-[11px] font-bold shadow-sm flex items-center gap-1.5 transition ${
              villageHud.gatesOpen
                ? 'bg-[#162C25]/94 border-[#71BD88]/65 text-[#B4F0C8] hover:border-[#9CE3B2]'
                : 'bg-[#1B252C]/92 border-white/20 text-[#C9D6D9] hover:border-[#E8AD55]/60'
            }`}
          >
            {villageHud.gatesOpen ? (
              <DoorOpen size={13} className="text-[#9CE3B2] shrink-0" aria-hidden />
            ) : (
              <DoorClosed size={13} className="text-[#AEC0C1] shrink-0" aria-hidden />
            )}
            <span>{villageHud.gatesOpen ? 'Gates: Open' : 'Gates: Closed'}</span>
          </button>
        )}
        {leaderPillText && (
          <button
            type="button"
            data-testid="watch-leader-decree-pill"
            onClick={() => {
              if (villageHud.activeDecree) {
                if (onOpenLiveDrama) onOpenLiveDrama();
                else openPanel({ kind: 'transcript' });
              } else if (villageHud.electedLeader?.atCamp && present(state, villageHud.electedLeader.id)) {
                onFollow(villageHud.electedLeader.id);
              } else if (onOpenLiveDrama) {
                onOpenLiveDrama();
              } else {
                openPanel({ kind: 'transcript' });
              }
            }}
            aria-label={
              villageHud.activeDecree
                ? `Leader Decree${villageHud.electedLeader ? ` (${villageHud.electedLeader.name})` : ''}: ${villageHud.activeDecree.text}`
                : `Leader: ${villageHud.electedLeader?.name ?? 'Colony'}`
            }
            title={
              villageHud.activeDecree
                ? `Leader Decree${villageHud.electedLeader ? ` (${villageHud.electedLeader.name})` : ''}: ${villageHud.activeDecree.text}`
                : `Leader: ${villageHud.electedLeader?.name ?? 'Colony'}`
            }
            className="shrink-0 whitespace-nowrap min-h-[44px] min-w-0 px-2.5 rounded-full bg-[#15252E]/94 border border-[#65B5CE]/55 text-[#DCEFF5] text-[11px] font-bold shadow-sm flex items-center gap-1.5 transition hover:border-[#98DBEC]"
          >
            <Crown size={13} className="text-[#98DBEC] shrink-0" aria-hidden />
            <span className="max-w-[170px] truncate sm:max-w-[260px]">{leaderPillText}</span>
          </button>
        )}
        {villageHud.physicalInnGuests.length > 0 && (
          <button
            type="button"
            data-testid="watch-inn-guests-pill"
            onClick={() => {
              const firstGuest = villageHud.physicalInnGuests[0];
              if (firstGuest) {
                onFollow(`place:${Number(firstGuest.x.toFixed(1))},${Number(firstGuest.y.toFixed(1))}`);
              }
            }}
            aria-label={`Focus Frontier Inn guest ${villageHud.physicalInnGuests[0].name} (${villageHud.physicalInnGuests.length} visiting)`}
            title={`Focus ${villageHud.physicalInnGuests[0].name} at the Frontier Inn`}
            className="shrink-0 whitespace-nowrap min-h-[44px] px-2.5 rounded-full bg-[#242016]/94 border border-[#E8AD55]/55 text-[#FBE1B2] text-[11px] font-bold shadow-sm flex items-center gap-1.5 transition hover:border-[#FFD28A]"
          >
            <Compass size={13} className="text-[#E8AD55] shrink-0" aria-hidden />
            <span className="rf-nums">Inn: {villageHud.physicalInnGuests.length}</span>
          </button>
        )}
        {tradePulse && (
          <button
            type="button"
            data-testid="watch-market-contract-pill"
            data-trade-pulse-kind={tradePulse.kind}
            onClick={() => {
              if (onOpenTrade) onOpenTrade();
              else if (onOpenLiveDrama) onOpenLiveDrama();
              else onPlans();
            }}
            aria-label={`Frontier Trade Pulse: ${tradePulse.detail}`}
            title={tradePulse.detail}
            className={`shrink-0 whitespace-nowrap min-h-[44px] min-w-0 px-2.5 rounded-full border text-[11px] font-bold shadow-sm flex items-center gap-1.5 transition ${
              tradePulse.kind === 'contract_ready'
                ? 'bg-[#162C23]/94 border-[#71BD88]/65 text-[#B4F0C8] hover:border-[#9CE3B2]'
                : 'bg-[#2B2214]/94 border-[#E8AD55]/60 text-[#FFD996] hover:border-[#FFE5B4]'
            }`}
          >
            <Coins
              size={13}
              className={
                tradePulse.kind === 'contract_ready'
                  ? 'text-[#9CE3B2] shrink-0'
                  : 'text-[#E8AD55] shrink-0'
              }
              aria-hidden
            />
            {tradePulse.kind === 'market_boom' ? (
              <>
                <span
                  data-testid="watch-market-boom-compact"
                  className="min-[480px]:hidden max-w-[175px] truncate"
                >
                  {tradePulse.compactLabel}
                </span>
                <span
                  data-testid="watch-market-boom-full"
                  className="hidden min-[480px]:inline max-w-[175px] truncate sm:max-w-[280px]"
                >
                  {tradePulse.label}
                </span>
              </>
            ) : (
              <span className="max-w-[175px] truncate sm:max-w-[280px]">{tradePulse.label}</span>
            )}
          </button>
        )}
        {districts.map((d) => (
          <button
            key={d.kind}
            type="button"
            data-testid={`watch-district-${d.kind}`}
            onClick={() => {
              if (d.focusTarget) onFollow(d.focusTarget);
            }}
            aria-label={`Focus ${d.label} district`}
            className="shrink-0 whitespace-nowrap min-h-[44px] px-2.5 rounded-full bg-[#15242B]/92 border border-[#65B5CE]/40 text-[#DCECF0] text-[11px] font-semibold shadow-sm flex items-center gap-1 transition hover:border-[#E8AD55]/60"
          >
            {d.kind === 'workshop' ? (
              <Hammer size={13} className="text-[#E8AD55] shrink-0" />
            ) : d.kind === 'tavern' ? (
              <Wine size={13} className="text-[#F1A543] shrink-0" />
            ) : d.kind === 'cafe' ? (
              <Coffee size={13} className="text-[#9CE3B2] shrink-0" />
            ) : (
              <Gamepad2 size={13} className="text-[#98DBEC] shrink-0" />
            )}
            <span>{d.label}</span>
          </button>
        ))}
      </div>
    )}
    <div className="rw-lower">
      {resumeLabel && <button className="rw-bar rw-resume min-h-[44px] whitespace-nowrap" onClick={()=>onFollow('director')}>
        <ScanEye size={17}/> Resume camera
      </button>}
      <div className="rw-bar rw-feed">
        {councilTicker && (
          <button
            type="button"
            data-testid="watch-council-ticker"
            data-council-status={councilTicker.status}
            onClick={() => {
              if (councilTicker.followTarget) onFollow(councilTicker.followTarget);
              else if (onOpenLiveDrama) onOpenLiveDrama();
              else openPanel({ kind: 'transcript' });
            }}
            aria-label={`AI Council decision: ${councilTicker.line}`}
            className="w-full min-h-[44px] min-w-0 px-3 py-1.5 border-b border-white/10 text-left flex items-center gap-2 text-xs text-[#E4EFF2] hover:bg-white/5 transition"
          >
            <span className={`shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wide ${councilBadgeTone}`}>
              <Bot size={11} />
              Council
            </span>
            <span className="min-w-0 flex-1 truncate font-medium">{councilTicker.line}</span>
          </button>
        )}
        {(captions || background) && <div className="rw-speaking min-w-0">
          <button className="rw-face min-h-[44px] min-w-[44px]" onClick={()=>openPanel(actor ? prompt : {kind:'transcript'})}
            aria-label={actor ? 'About '+actor.name : 'View transcript'}>
            {actor ? <CharacterPortraitSVG pawn={actor} size={46} animate={false}/> : <History size={20}/>}
          </button>
          <button data-plan-source="watch" className="rw-words min-h-[44px] min-w-0" onClick={openMessage}
            onPointerDown={()=>{pressed.current=read;}}
            onPointerCancel={()=>{pressed.current=null;}}
            onKeyDown={()=>{pressed.current=null;}}
            aria-label={(target?.result ? 'Project result' : target ? 'Colony plans' : heading) + ' · ' + line}>
            <span className="rw-byline min-w-0"><strong className="truncate">{heading}</strong>
              {event && <small className="truncate">{watchTopic(event)}{read.story?' ›':''}
                {' · '}{eventClock(state,event).slice(-5)}</small>}
              {observation && !event && !background && <small>{eventClock(state,observation).slice(-5)}</small>}
              {background && <small>Paused</small>}
            </span>
            <span className="rw-line break-words" data-testid="watch-caption" key={event?.id}>{line}</span>
          </button>
        </div>}
        <div className="rw-tools">
          <label
            className="rw-follow shrink-0 whitespace-nowrap"
            style={{ flex: '0 0 auto', maxWidth: '116px' }}
            title={follow === 'director' ? 'Automatic camera' : followLabel}
          >
            <Focus size={16} className="shrink-0" aria-hidden />
            <span aria-hidden className="whitespace-nowrap">{followLabel}</span>
            <select aria-label="Follow" value={follow ?? ''} onChange={e=>onFollow(e.target.value || null)}>
              <option value="director">Automatic camera</option>
              <option value="">Fixed camera</option>
              <option value="project">Project</option>
              {pinned && <option value={follow!}>Location</option>}
              {unavailable && <option value={follow!} disabled>Away</option>}
              {crew.map(p=><option key={p.id} value={p.id}>Follow {p.name}</option>)}
            </select>
          </label>
          <button onClick={()=>openPanel({kind:'transcript'})} aria-label="Transcript" title="Transcript and captions" className="min-h-[44px] min-w-[44px] shrink-0">
            {captions ? <History size={18}/> : <Captions size={18}/>}
          </button>
          {onOpenLiveDrama && (
            <button
              type="button"
              data-testid="watch-live-drama-btn"
              onClick={onOpenLiveDrama}
              aria-label="Live AI Mind and Colony Drama"
              title="Live AI Mind & Colony Drama"
              className="min-h-[44px] shrink-0 whitespace-nowrap"
            >
              <Sparkles size={16} className="shrink-0" aria-hidden />
              <span>Mind</span>
            </button>
          )}
          <button onClick={()=>openPanel(actor ? prompt : {kind:'transcript'})} className="min-h-[44px] shrink-0 whitespace-nowrap">Why?</button>
          <button onClick={()=>onPlans()} aria-label="Plans" title="Plans" className="rw-plans min-h-[44px] shrink-0 whitespace-nowrap">
            <ClipboardList size={20}/><span>Plans</span>
          </button>
          {active && <button onClick={()=>openPanel({kind:'takeover'})} className="rw-take min-h-[44px] shrink-0 whitespace-nowrap">Take over</button>}
        </div>
      </div>
    </div>
    {panel && <WatchPanels wakeUnavailable={wakeUnavailable} state={state} panel={panel} project={task} captions={captions}
      toggleCaptions={()=>{
        if (captions) silentCaptions.add(state); else silentCaptions.delete(state);
        setCaptions(!captions);
      }}
      onClose={close} onPanel={setPanel} onActivate={activate} onTakeOver={take}
      onLocate={id=>{close();onFollow(id);}}/>}
    {aiMindOpen && aiMindHud && (
      <div
        data-testid="watchbar-ai-mind-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Live AI Mind and Inter-AI Council Chat"
        onClick={() => setAiMindOpen(false)}
        className="fixed inset-0 z-50 pointer-events-auto bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-2 sm:p-4"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-[min(100%,520px)] max-h-[calc(100dvh-16px)] sm:max-h-[86dvh] min-w-0 flex flex-col overflow-hidden gap-1.5"
        >
          {civPulse && (
            <section
              data-testid="watchbar-civ-pulse-strip"
              aria-label="Civilization Pulse"
              className="shrink-0 rounded-2xl bg-slate-950/95 border border-slate-700/75 px-3 py-2 shadow-xl min-w-0 overflow-hidden"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Crown size={14} className="text-amber-300 shrink-0" aria-hidden />
                  <span className="text-[11px] font-bold uppercase tracking-wide text-slate-200 truncate">
                    Civilization Pulse
                  </span>
                  <span
                    data-testid="watchbar-civ-pulse-era-badge"
                    className="px-1.5 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/35 text-[10px] font-semibold text-amber-200 truncate"
                  >
                    {civPulse.eraLabel}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    data-testid="watchbar-civ-pulse-plans-btn"
                    onClick={() => {
                      setAiMindOpen(false);
                      onPlans();
                    }}
                    disabled={!onPlans}
                    aria-label="Open Colony Plans"
                    className="min-h-[44px] px-2.5 rounded-xl bg-slate-800/90 hover:bg-slate-700/90 border border-slate-600/60 text-xs font-semibold text-slate-100 disabled:opacity-50 disabled:text-slate-400 transition inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <ClipboardList size={13} className="shrink-0" aria-hidden />
                    <span>Plans</span>
                  </button>
                  <button
                    type="button"
                    data-testid="watchbar-civ-pulse-close-btn"
                    onClick={() => setAiMindOpen(false)}
                    disabled={false}
                    aria-label="Close Civilization Pulse and AI Mind"
                    className="min-h-[44px] px-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700/70 text-xs font-semibold text-slate-200 disabled:opacity-50 disabled:text-slate-400 transition inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <X size={13} className="shrink-0" aria-hidden />
                    <span>Close</span>
                  </button>
                </div>
              </div>
              <div className="mt-1.5 grid grid-cols-2 sm:grid-cols-4 gap-1.5 min-w-0">
                <div
                  data-testid="watchbar-civ-pulse-era"
                  className="rounded-xl bg-slate-900/85 border border-slate-700/60 px-2 py-1.5 min-w-0"
                >
                  <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    <Sparkles size={11} className="text-amber-300 shrink-0" aria-hidden />
                    <span className="truncate">Active Era</span>
                  </div>
                  <div className="text-xs font-bold text-slate-100 truncate mt-0.5" title={civPulse.eraLabel}>
                    {civPulse.eraLabel}
                  </div>
                </div>
                <div
                  data-testid="watchbar-civ-pulse-federation"
                  className="rounded-xl bg-slate-900/85 border border-slate-700/60 px-2 py-1.5 min-w-0"
                >
                  <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    <Globe size={11} className="text-sky-300 shrink-0" aria-hidden />
                    <span className="truncate">Federation</span>
                  </div>
                  <div
                    className="text-xs font-bold text-slate-100 truncate mt-0.5 rf-nums"
                    title={civPulse.federationName ? `${civPulse.federationName} (${civPulse.federationLabel})` : civPulse.federationLabel}
                  >
                    {civPulse.federationLabel}
                  </div>
                </div>
                <div
                  data-testid="watchbar-civ-pulse-forces"
                  className="rounded-xl bg-slate-900/85 border border-slate-700/60 px-2 py-1.5 min-w-0"
                >
                  <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    <Shield size={11} className="text-emerald-300 shrink-0" aria-hidden />
                    <span className="truncate">Armor &amp; Mechs</span>
                  </div>
                  <div className="text-xs font-bold text-slate-100 truncate mt-0.5 rf-nums" title={civPulse.forcesLabel}>
                    {civPulse.forcesLabel}
                  </div>
                </div>
                <div
                  data-testid="watchbar-civ-pulse-endgame"
                  className="rounded-xl bg-slate-900/85 border border-slate-700/60 px-2 py-1.5 min-w-0"
                >
                  <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    <Rocket size={11} className="text-violet-300 shrink-0" aria-hidden />
                    <span className="truncate">Monolith &amp; Ship</span>
                  </div>
                  <div className="text-[11px] font-bold text-slate-100 truncate mt-0.5" title={civPulse.endgameLabel}>
                    {civPulse.monolithLabel} · {civPulse.gravshipLabel}
                  </div>
                </div>
              </div>
              {civGridBadge && (
                <div
                  data-testid="wave49-watch-civ-grid-strip"
                  aria-label={civGridBadge.summaryLine}
                  className="mt-1.5 pt-1.5 border-t border-slate-800/80 grid grid-cols-2 sm:grid-cols-4 gap-1.5 min-w-0 overflow-hidden"
                >
                  <div
                    data-testid="wave49-watch-stage-badge"
                    title={`${civGridBadge.stageLabel} · ${civGridBadge.stageTitle} (${civGridBadge.overallProgressPct}%) — ${civGridBadge.nextObjective}`}
                    className="rounded-lg bg-amber-500/10 border border-amber-400/35 px-2 py-1 flex items-center gap-1 min-w-0 text-[10px] font-bold text-amber-200 rf-nums"
                  >
                    <Rocket size={11} className="text-amber-300 shrink-0" aria-hidden />
                    <span className="truncate">{civGridBadge.stageLabel}</span>
                  </div>
                  <div
                    data-testid="wave49-watch-grid-badge"
                    title={`Masterplan Grid Score ${civGridBadge.layoutScore}/100 · 2-Tile Avenues ${civGridBadge.avenueCompletionPct}% paved`}
                    className="rounded-lg bg-sky-500/10 border border-sky-400/35 px-2 py-1 flex items-center gap-1 min-w-0 text-[10px] font-bold text-sky-200 rf-nums"
                  >
                    <Building2 size={11} className="text-sky-300 shrink-0" aria-hidden />
                    <span className="truncate">{civGridBadge.gridScoreLabel}</span>
                  </div>
                  <div
                    data-testid="wave49-watch-school-badge"
                    title={civGridBadge.schoolhouseActive ? `Indoor Children's Schoolhouse Active (${civGridBadge.schoolDeskCount} operational)` : "Indoor Children's Schoolhouse Pending"}
                    className={`rounded-lg border px-2 py-1 flex items-center gap-1 min-w-0 text-[10px] font-bold ${
                      civGridBadge.schoolhouseActive
                        ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                        : 'bg-slate-900/85 border-slate-700/60 text-slate-300'
                    }`}
                  >
                    <GraduationCap
                      size={11}
                      className={civGridBadge.schoolhouseActive ? 'text-emerald-300 shrink-0' : 'text-slate-400 shrink-0'}
                      aria-hidden
                    />
                    <span className="truncate">{civGridBadge.schoolhouseLabel}</span>
                  </div>
                  <div
                    data-testid="wave49-watch-power-badge"
                    title={civGridBadge.zeroPointPowerW > 0 ? `Zero-Point Clean Power: ${civGridBadge.zeroPointPowerLabel}` : 'Zero-Point Reactor: +5,000W clean power per unit'}
                    className={`rounded-lg border px-2 py-1 flex items-center gap-1 min-w-0 text-[10px] font-bold rf-nums ${
                      civGridBadge.zeroPointPowerW > 0
                        ? 'bg-cyan-500/15 border-cyan-400/45 text-cyan-200'
                        : 'bg-slate-900/85 border-slate-700/60 text-slate-300'
                    }`}
                  >
                    <Zap
                      size={11}
                      className={civGridBadge.zeroPointPowerW > 0 ? 'text-cyan-300 shrink-0' : 'text-slate-400 shrink-0'}
                      aria-hidden
                    />
                    <span className="truncate">{civGridBadge.zeroPointPowerLabel}</span>
                  </div>
                </div>
              )}
              {mobileAudit && (
                <div
                  data-testid="wave54-watch-mobile-audit"
                  aria-label={mobileAudit.statusSummaryLine}
                  className="mt-1.5 pt-1.5 border-t border-slate-800/80 flex flex-col sm:flex-row sm:flex-wrap gap-1.5 min-w-0 overflow-hidden"
                >
                  <div
                    data-testid="wave54-watch-world-badge"
                    title={mobileAudit.activeWorldLabel}
                    className={`rounded-lg border px-2 py-1 flex items-center gap-1.5 min-w-0 text-[10px] font-bold ${
                      mobileAudit.isExoplanet
                        ? 'bg-cyan-500/15 border-cyan-400/45 text-cyan-200'
                        : 'bg-slate-900/85 border-slate-700/60 text-slate-200'
                    }`}
                  >
                    <Globe
                      size={11}
                      className={mobileAudit.isExoplanet ? 'text-cyan-300 shrink-0' : 'text-sky-300 shrink-0'}
                      aria-hidden
                    />
                    <span className="truncate break-words">{mobileAudit.activeWorldLabel}</span>
                  </div>
                  <div
                    data-testid="wave54-watch-grid-health-badge"
                    title={mobileAudit.gridHealthLabel}
                    className={`rounded-lg border px-2 py-1 flex items-center gap-1.5 min-w-0 text-[10px] font-bold rf-nums ${
                      mobileAudit.solarFlare || mobileAudit.powerHeadroomW < 0
                        ? 'bg-amber-500/15 border-amber-400/45 text-amber-200'
                        : 'bg-emerald-500/10 border-emerald-400/35 text-emerald-200'
                    }`}
                  >
                    <Zap
                      size={11}
                      className={
                        mobileAudit.solarFlare || mobileAudit.powerHeadroomW < 0
                          ? 'text-amber-300 shrink-0'
                          : 'text-emerald-300 shrink-0'
                      }
                      aria-hidden
                    />
                    <span className="truncate break-words">{mobileAudit.gridHealthLabel}</span>
                  </div>
                  {mobileAudit.activeFestivalLabel && (
                    <div
                      data-testid="wave54-watch-festival-badge"
                      title={mobileAudit.activeFestivalLabel}
                      className="rounded-lg bg-amber-500/15 border border-amber-400/45 px-2 py-1 flex items-center gap-1.5 min-w-0 text-[10px] font-bold text-amber-200"
                    >
                      <Sparkles size={11} className="text-amber-300 shrink-0" aria-hidden />
                      <span className="truncate break-words">{mobileAudit.activeFestivalLabel}</span>
                    </div>
                  )}
                  {mobileAudit.urgentAlertLabel && (
                    <div
                      data-testid="wave54-watch-urgent-alert-badge"
                      data-alert-kind={mobileAudit.urgentAlertKind ?? undefined}
                      role="status"
                      title={mobileAudit.urgentAlertLabel}
                      className="rounded-lg bg-rose-950/90 border border-rose-400/60 px-2 py-1 flex items-center gap-1.5 min-w-0 text-[10px] font-extrabold text-rose-200"
                    >
                      <AlertTriangle size={11} className="text-rose-300 shrink-0" aria-hidden />
                      <span className="truncate break-words">{mobileAudit.urgentAlertLabel}</span>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}
          <Suspense
            fallback={
              <div
                data-testid="watchbar-ai-mind-loading"
                className="rounded-2xl bg-slate-950/95 border border-slate-700/70 p-4 text-xs text-slate-300 shadow-2xl"
              >
                Loading Live AI Mind &amp; Council Dialogue…
              </div>
            }
          >
            <LazyAiMindFeedPanel
              stream={aiMindHud.stream}
              onClose={() => setAiMindOpen(false)}
              onSelectActor={(actorId) => {
                if (actorId && actorId !== 'leader' && present(state, actorId)) {
                  onFollow(actorId);
                }
              }}
              className="flex-1 max-h-full min-h-0"
            />
          </Suspense>
        </div>
      </div>
    )}
  </section>;
}
