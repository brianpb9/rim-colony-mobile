import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BookOpen,
  Bot,
  Brain,
  CheckCircle2,
  Clock,
  Copy,
  Cpu,
  Globe,
  MessageSquare,
  Pause,
  Play,
  Rocket,
  Search,
  Shield,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  filterAiMindStream,
  formatActorRoleLabel,
  formatAiTimestamp,
  formatBrainSourceLabel,
  formatCategoryLabel,
  formatDialogueIntentLabel,
  formatReadableAiDigest,
  sanitizeHumanDisplayText,
  type AiBrainSource,
  type AiMindStreamFilter,
  type AiMindStreamState,
  type AiThoughtCategory,
  type AiThoughtEntry,
  type InterAiDialogueIntent,
  type InterAiDialogueTurn,
} from '../game/systems/aiThoughtStream';
import {
  deserializeAlienTechAscension,
  type AlienTechAscensionState,
} from '../game/systems/alienTechAscension';
import {
  deserializeLivingTownMemoirs,
  type LivingTownMemoirsState,
} from '../game/systems/livingTownMemoirs';
import {
  deserializeOffworldMigration,
  type OffworldMigrationState,
} from '../game/systems/offworldMigration';
import {
  deserializeRivalGeopolitics,
  type RivalGeopoliticsState,
} from '../game/systems/rivalGeopolitics';
import type { GameState } from '../game/types';

export type AiMindFeedTab = 'leader_mind' | 'ai_chat' | 'sim_actions';

export interface AiMindTabMeta {
  id: AiMindFeedTab;
  label: string;
  count: number;
}

export interface AiMindActorChip {
  id: string;
  label: string;
  roleLabel: string;
  count: number;
}

export interface AiMindCategoryChip {
  id: 'all' | AiThoughtCategory;
  label: string;
  count: number;
}

export interface AiMindDecisionOptionView {
  label: string;
  score: number;
  barWidthPct: number;
  chosen: boolean;
  rejectedReason: string | null;
}

export interface AiMindDecisionCardView {
  id: number;
  day: number;
  hour: number;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorRoleLabel: string;
  speakerBadge?: Wave54SpeakerBadge;
  whyDecided?: string;
  brainSource: AiBrainSource;
  brainSourceBadge: 'Live LLM' | 'Colony Brain';
  category: AiThoughtCategory;
  categoryLabel: string;
  situation: string;
  options: AiMindDecisionOptionView[];
  decision: string;
  actionTaken: string;
  outcome: string;
  hasOutcome: boolean;
  linkedDialogueCount: number;
}

export interface AiMindDialogueBubbleView {
  id: number;
  day: number;
  hour: number;
  timestamp: string;
  speakerId: string;
  speakerName: string;
  speakerRoleLabel: string;
  speakerBadge?: Wave54SpeakerBadge;
  targetName: string;
  routeLabel: string;
  intent: InterAiDialogueIntent;
  intentLabel: string;
  message: string;
  linkedDecisionId: number | null;
  linkedDecisionLabel: string | null;
  isLeaderSpeaker: boolean;
}

export interface AiMindSimActionRowView {
  id: string;
  entryId: number;
  day: number;
  hour: number;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorRoleLabel: string;
  kind: 'decision' | 'dialogue';
  badgeLabel: string;
  headline: string;
  detail: string;
  outcome: string | null;
  brainSourceBadge: 'Live LLM' | 'Colony Brain' | null;
}

export interface AiMindFeedViewModel {
  activeTab: AiMindFeedTab;
  tabs: AiMindTabMeta[];
  actorChips: AiMindActorChip[];
  categoryChips: AiMindCategoryChip[];
  decisionCards: AiMindDecisionCardView[];
  dialogueBubbles: AiMindDialogueBubbleView[];
  simActions: AiMindSimActionRowView[];
  summary: {
    totalThoughts: number;
    totalDialogues: number;
    visibleDecisions: number;
    visibleDialogues: number;
    visibleActions: number;
    liveLlmCount: number;
    tacticalBrainCount: number;
    hasAnyData: boolean;
  };
  digestText: string;
  emptyStateMessage: string;
}

export interface AiMindFeedPanelProps {
  stream: AiMindStreamState | null | undefined;
  state?: GameState | null;
  initialTab?: AiMindFeedTab;
  initialInnovCategory?: Wave44AiMindInnovCategory;
  initialClarityCategory?: Wave54AiMindClarityCategory;
  onClose?: () => void;
  onSelectActor?: (actorId: string) => void;
  className?: string;
}

const ALL_CATEGORIES: readonly AiThoughtCategory[] = [
  'building',
  'defense',
  'medical',
  'economy',
  'research',
  'innovation',
  'faith',
  'diplomacy',
] as const;

function normalizeTab(tab: AiMindFeedTab | string | undefined): AiMindFeedTab {
  if (tab === 'ai_chat' || tab === 'sim_actions' || tab === 'leader_mind') {
    return tab;
  }
  return 'leader_mind';
}

function isLeaderIdentity(id: string, role: string): boolean {
  const lowerId = id.toLowerCase();
  const lowerRole = role.toLowerCase();
  return (
    lowerId === 'leader' ||
    lowerId === 'leader_ai' ||
    lowerRole === 'leader_ai' ||
    lowerRole.includes('leader')
  );
}

function formatSpeakerHeader(speakerName: string, speakerRoleLabel: string): string {
  const cleanName = sanitizeHumanDisplayText(speakerName) || 'Colonist';
  const cleanRole = sanitizeHumanDisplayText(speakerRoleLabel);
  if (!cleanRole || cleanName.toLowerCase() === cleanRole.toLowerCase()) {
    return cleanName;
  }
  return `${cleanName} (${cleanRole})`;
}

/**
 * Pure, zero-mutation view-model builder for `AiMindFeedPanel`.
 * Safe on empty, sparse, null, undefined, or full ring-buffered streams.
 */
export function buildAiMindFeedViewModel(
  stream: AiMindStreamState | null | undefined,
  activeTab: AiMindFeedTab = 'leader_mind',
  filter: AiMindStreamFilter = {}
): AiMindFeedViewModel {
  const tab = normalizeTab(activeTab);
  const unfiltered = filterAiMindStream(stream, {});
  const filtered = filterAiMindStream(stream, filter);

  const allThoughts = unfiltered.thoughts;
  const allDialogues = unfiltered.dialogues;

  const thoughtById = new Map<number, AiThoughtEntry>();
  const dialogueCountByDecision = new Map<number, number>();
  let liveLlmCount = 0;
  let tacticalBrainCount = 0;

  for (const t of allThoughts) {
    thoughtById.set(t.id, t);
    if (t.brainSource === 'llm_live') liveLlmCount++;
    else tacticalBrainCount++;
  }

  for (const d of allDialogues) {
    if (d.linkedDecisionId != null) {
      dialogueCountByDecision.set(
        d.linkedDecisionId,
        (dialogueCountByDecision.get(d.linkedDecisionId) ?? 0) + 1
      );
    }
  }

  // Actor chips for Sim Actions & filtering (All, Leader, then individual colonists/specialists)
  const actorMap = new Map<string, { label: string; roleLabel: string; count: number }>();
  let leaderActivityCount = 0;

  for (const t of allThoughts) {
    const roleLabel = formatActorRoleLabel(t.actorRole);
    const nameLabel = sanitizeHumanDisplayText(t.actorName) || roleLabel;
    if (isLeaderIdentity(t.actorId, t.actorRole)) {
      leaderActivityCount++;
      continue;
    }
    const existing = actorMap.get(t.actorId);
    if (existing) {
      existing.count++;
    } else {
      actorMap.set(t.actorId, { label: nameLabel, roleLabel, count: 1 });
    }
  }

  for (const d of allDialogues) {
    const roleLabel = sanitizeHumanDisplayText(d.speakerRole) || 'Specialist';
    const nameLabel = sanitizeHumanDisplayText(d.speakerName) || roleLabel;
    if (isLeaderIdentity(d.speakerId, d.speakerRole)) {
      leaderActivityCount++;
      continue;
    }
    const existing = actorMap.get(d.speakerId);
    if (existing) {
      existing.count++;
    } else {
      actorMap.set(d.speakerId, { label: nameLabel, roleLabel, count: 1 });
    }
  }

  const individualActorChips: AiMindActorChip[] = Array.from(actorMap.entries())
    .map(([id, meta]) => ({
      id,
      label: meta.label,
      roleLabel: meta.roleLabel,
      count: meta.count,
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  const totalCombinedActions = allThoughts.length + allDialogues.length;
  const actorChips: AiMindActorChip[] = [
    { id: 'all', label: 'All', roleLabel: 'Everyone', count: totalCombinedActions },
    { id: 'leader', label: 'Leader', roleLabel: 'Leader AI', count: leaderActivityCount },
    ...individualActorChips,
  ];

  // Category chips (All + populated categories)
  const categoryCounts = new Map<AiThoughtCategory, number>();
  for (const t of allThoughts) {
    categoryCounts.set(t.category, (categoryCounts.get(t.category) ?? 0) + 1);
  }
  const categoryChips: AiMindCategoryChip[] = [
    { id: 'all', label: 'All', count: allThoughts.length },
    ...ALL_CATEGORIES.filter((cat) => (categoryCounts.get(cat) ?? 0) > 0).map((cat) => ({
      id: cat,
      label: formatCategoryLabel(cat),
      count: categoryCounts.get(cat) ?? 0,
    })),
  ];

  // Tab 1: Decision Cards (newest first)
  const decisionCards: AiMindDecisionCardView[] = filtered.thoughts
    .slice()
    .sort((a, b) => b.id - a.id)
    .map((t) => {
      const options: AiMindDecisionOptionView[] = t.optionsConsidered
        .slice()
        .sort((a, b) => Number(Boolean(b.chosen)) - Number(Boolean(a.chosen)) || b.score - a.score)
        .map((opt) => {
          const score = Math.max(0, Math.min(100, Math.round(opt.score)));
          return {
            label: sanitizeWave54AiMindText(opt.label, 'Evaluate option'),
            score,
            barWidthPct: Math.max(8, score),
            chosen: Boolean(opt.chosen),
            rejectedReason: opt.chosen
              ? null
              : opt.rejectedReason
                ? sanitizeWave54AiMindText(opt.rejectedReason)
                : 'Lower priority score for current conditions.',
          };
        });

      const actorName = sanitizeWave54AiMindText(t.actorName, 'Leader AI');
      const actorRoleLabel = formatActorRoleLabel(t.actorRole);
      const situationText = sanitizeWave54AiMindText(t.situation);
      const decisionText = sanitizeWave54AiMindText(t.decision);
      const actionText = sanitizeWave54AiMindText(t.actionTaken);
      const outcomeText = t.outcome ? sanitizeWave54AiMindText(t.outcome) : '';
      const speakerBadge = resolveWave54SpeakerBadge({
        actorId: t.actorId,
        actorRole: t.actorRole,
        actorName,
        kind: 'decision',
        category: t.category,
      });
      const chosenOpt = options.find((o) => o.chosen) ?? options[0];
      const rejectedOpt = options.find((o) => !o.chosen);
      const whyDecided = buildWave54CompactWhyDecided({
        situation: situationText,
        chosenLabel: chosenOpt?.label,
        chosenScore: chosenOpt?.score,
        rejectedReason: rejectedOpt?.rejectedReason ?? undefined,
        decision: decisionText,
        actionTaken: actionText,
      });

      return {
        id: t.id,
        day: t.day,
        hour: t.hour,
        timestamp: formatAiTimestamp(t.day, t.hour),
        actorId: t.actorId,
        actorName,
        actorRoleLabel,
        speakerBadge,
        whyDecided,
        brainSource: t.brainSource,
        brainSourceBadge: formatBrainSourceLabel(t.brainSource),
        category: t.category,
        categoryLabel: formatCategoryLabel(t.category),
        situation: situationText,
        options,
        decision: decisionText,
        actionTaken: actionText,
        outcome: outcomeText || 'In progress — awaiting field report.',
        hasOutcome: outcomeText.length > 0,
        linkedDialogueCount: dialogueCountByDecision.get(t.id) ?? 0,
      };
    });

  // Tab 2: Inter-AI Dialogue Bubbles
  // Group by exchange (linkedDecisionId) with newest exchange first, natural turn order inside each exchange.
  const exchangeGroups = new Map<string, { maxId: number; turns: InterAiDialogueTurn[] }>();
  for (const d of filtered.dialogues) {
    const key = d.linkedDecisionId != null ? `dec-${d.linkedDecisionId}` : `turn-${d.id}`;
    const group = exchangeGroups.get(key);
    if (group) {
      group.turns.push(d);
      if (d.id > group.maxId) group.maxId = d.id;
    } else {
      exchangeGroups.set(key, { maxId: d.id, turns: [d] });
    }
  }

  const orderedDialogues: InterAiDialogueTurn[] = Array.from(exchangeGroups.values())
    .sort((a, b) => b.maxId - a.maxId)
    .flatMap((group) => group.turns.slice().sort((a, b) => a.id - b.id));

  const dialogueBubbles: AiMindDialogueBubbleView[] = orderedDialogues.map((d) => {
    const speakerName = sanitizeWave54AiMindText(d.speakerName, 'Colonist');
    const speakerRoleLabel = sanitizeWave54AiMindText(d.speakerRole, 'Specialist');
    const targetName = sanitizeWave54AiMindText(d.targetName, 'Leader AI');
    const linkedThought = d.linkedDecisionId != null ? thoughtById.get(d.linkedDecisionId) : undefined;
    const speakerBadge = resolveWave54SpeakerBadge({
      actorId: d.speakerId,
      actorRole: d.speakerRole,
      actorName: speakerName,
      kind: 'dialogue',
    });
    return {
      id: d.id,
      day: d.day,
      hour: d.hour,
      timestamp: formatAiTimestamp(d.day, d.hour),
      speakerId: d.speakerId,
      speakerName,
      speakerRoleLabel,
      speakerBadge,
      targetName,
      routeLabel: `${formatSpeakerHeader(speakerName, speakerRoleLabel)} -> ${targetName}`,
      intent: d.intent,
      intentLabel: formatDialogueIntentLabel(d.intent),
      message: sanitizeWave54AiMindText(d.message),
      linkedDecisionId: d.linkedDecisionId ?? null,
      linkedDecisionLabel: linkedThought ? sanitizeWave54AiMindText(linkedThought.decision) : null,
      isLeaderSpeaker: isLeaderIdentity(d.speakerId, d.speakerRole),
    };
  });

  // Tab 3: Sim Actions (unified per-colonist timeline, newest first)
  const simActions: AiMindSimActionRowView[] = [
    ...filtered.thoughts.map((t): AiMindSimActionRowView => ({
      id: `thought-${t.id}`,
      entryId: t.id,
      day: t.day,
      hour: t.hour,
      timestamp: formatAiTimestamp(t.day, t.hour),
      actorId: t.actorId,
      actorName: sanitizeWave54AiMindText(t.actorName, 'Leader AI'),
      actorRoleLabel: formatActorRoleLabel(t.actorRole),
      kind: 'decision',
      badgeLabel: formatCategoryLabel(t.category),
      headline: sanitizeWave54AiMindText(t.decision),
      detail: sanitizeWave54AiMindText(t.actionTaken),
      outcome: t.outcome ? sanitizeWave54AiMindText(t.outcome) : null,
      brainSourceBadge: formatBrainSourceLabel(t.brainSource),
    })),
    ...filtered.dialogues.map((d): AiMindSimActionRowView => {
      const targetName = sanitizeWave54AiMindText(d.targetName, 'Leader AI');
      const intentLabel = formatDialogueIntentLabel(d.intent);
      return {
        id: `dialogue-${d.id}`,
        entryId: d.id,
        day: d.day,
        hour: d.hour,
        timestamp: formatAiTimestamp(d.day, d.hour),
        actorId: d.speakerId,
        actorName: sanitizeWave54AiMindText(d.speakerName, 'Colonist'),
        actorRoleLabel: sanitizeWave54AiMindText(d.speakerRole, 'Specialist'),
        kind: 'dialogue',
        badgeLabel: intentLabel,
        headline: `${intentLabel} to ${targetName}`,
        detail: sanitizeWave54AiMindText(d.message),
        outcome: null,
        brainSourceBadge: null,
      };
    }),
  ].sort((a, b) => b.entryId - a.entryId);

  const tabs: AiMindTabMeta[] = [
    { id: 'leader_mind', label: 'Leader Mind', count: decisionCards.length },
    { id: 'ai_chat', label: 'AI Chat', count: dialogueBubbles.length },
    { id: 'sim_actions', label: 'Sim Actions', count: simActions.length },
  ];

  const hasAnyFilter = Boolean(
    (filter.actorId && filter.actorId !== 'all') ||
      (filter.category && filter.category !== 'all') ||
      (filter.searchQuery && filter.searchQuery.trim().length > 0) ||
      (filter.brainSource && filter.brainSource !== 'all')
  );

  const emptyStateMessage = hasAnyFilter
    ? 'No AI thoughts or messages match your current filter. Clear the filter to view the full council stream.'
    : tab === 'leader_mind'
      ? 'No Leader Mind decisions logged yet. Decisions and ranked options will appear here as the AI evaluates colony needs.'
      : tab === 'ai_chat'
        ? 'No Inter-AI Council conversations yet. Specialists, stewards, and the Leader AI will coordinate here as events unfold.'
        : 'No colonist simulation actions recorded yet. Enable autopilot or let time advance to watch each colonist act.';

  const digestText = formatReadableAiDigest({
    thoughts: filtered.thoughts,
    dialogues: filtered.dialogues,
    nextId: Math.max(1, (stream?.nextId ?? 1)),
  });

  return {
    activeTab: tab,
    tabs,
    actorChips,
    categoryChips,
    decisionCards,
    dialogueBubbles,
    simActions,
    summary: {
      totalThoughts: allThoughts.length,
      totalDialogues: allDialogues.length,
      visibleDecisions: decisionCards.length,
      visibleDialogues: dialogueBubbles.length,
      visibleActions: simActions.length,
      liveLlmCount,
      tacticalBrainCount,
      hasAnyData: allThoughts.length > 0 || allDialogues.length > 0,
    },
    digestText,
    emptyStateMessage,
  };
}

function intentBadgeClasses(intent: InterAiDialogueIntent): string {
  switch (intent) {
    case 'proposal':
      return 'bg-sky-500/20 border-sky-400/50 text-sky-200';
    case 'approval':
      return 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200';
    case 'objection':
      return 'bg-rose-500/20 border-rose-400/50 text-rose-200';
    case 'warning':
      return 'bg-amber-500/20 border-amber-400/50 text-amber-200';
    case 'negotiation':
      return 'bg-violet-500/20 border-violet-400/50 text-violet-200';
    case 'report':
    default:
      return 'bg-slate-700/70 border-slate-500/60 text-slate-200';
  }
}

function categoryBadgeClasses(category: AiThoughtCategory): string {
  switch (category) {
    case 'defense':
      return 'bg-rose-500/15 border-rose-400/45 text-rose-200';
    case 'medical':
      return 'bg-teal-500/15 border-teal-400/45 text-teal-200';
    case 'building':
      return 'bg-amber-500/15 border-amber-400/45 text-amber-200';
    case 'research':
    case 'innovation':
      return 'bg-indigo-500/15 border-indigo-400/45 text-indigo-200';
    case 'faith':
      return 'bg-purple-500/15 border-purple-400/45 text-purple-200';
    case 'diplomacy':
      return 'bg-cyan-500/15 border-cyan-400/45 text-cyan-200';
    case 'economy':
    default:
      return 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200';
  }
}

export type Wave44AiMindInnovCategory = 'all' | 'council' | 'innovations' | 'dynasty';

export interface Wave44CategoryChipView {
  id: Wave44AiMindInnovCategory;
  label: 'All' | 'Council' | 'Innovations' | 'Dynasty';
  count: number;
}

export interface Wave44InnovationItemView {
  id: string;
  title: string;
  domain: string;
  status: 'proposed' | 'active' | 'completed';
  statusLabel: 'Proposed' | 'In R&D' | 'Completed';
  progressPct: number;
  proposerName: string;
  summary: string;
  proposedDay: number;
  breakthroughDay: number | null;
}

export interface Wave44StreamEntryView {
  id: string;
  category: Exclude<Wave44AiMindInnovCategory, 'all'>;
  categoryLabel: 'Council' | 'Innovations' | 'Dynasty';
  kind: 'innovation' | 'wedding' | 'graduation' | 'schooling' | 'debate' | 'decision';
  kindLabel: string;
  day: number;
  timestamp: string;
  actorName: string;
  headline: string;
  detail: string;
  progressPct: number | null;
  domainLabel: string | null;
  sortOrder: number;
}

export interface Wave44AiMindInnovViewModel {
  activeCategory: Wave44AiMindInnovCategory;
  categoryChips: Wave44CategoryChipView[];
  counts: {
    all: number;
    council: number;
    innovations: number;
    dynasty: number;
  };
  innovations: Wave44InnovationItemView[];
  activeOrProposedInnovations: Wave44InnovationItemView[];
  dynastyHighlights: Wave44StreamEntryView[];
  councilDebates: Wave44StreamEntryView[];
  allEntries: Wave44StreamEntryView[];
  visibleEntries: Wave44StreamEntryView[];
  summary: {
    totalInnovations: number;
    activeOrProposedCount: number;
    completedInnovationsCount: number;
    weddingCount: number;
    graduationCount: number;
    schoolingCount: number;
    debateCount: number;
    hasAnyData: boolean;
  };
  emptyStateMessage: string;
}

interface Wave44StateLike {
  day?: number;
  pawns?: Array<{ id?: string; name?: string }>;
  livingExpansion?: {
    dynastyInnov?: unknown;
    aiMindStream?: AiMindStreamState | null;
    aiThoughtStream?: AiMindStreamState | null;
    rivalGeopolitics?: unknown;
    townMemoirs?: unknown;
    offworld?: unknown;
    activeExoplanet?: unknown;
    alienAscension?: unknown;
    storyteller?: unknown;
  };
  wave43DynastyInnov?: unknown;
  wave46AlienAscension?: unknown;
  wave47Storyteller?: unknown;
  wave50Offworld?: unknown;
  aiMindStream?: AiMindStreamState | null;
  aiThoughtStream?: AiMindStreamState | null;
}

const WAVE44_INNOVATION_CATALOG_LOOKUP: Readonly<
  Record<string, { title: string; domain: string; summary: string }>
> = {
  'thermal-reclaim': {
    title: 'Thermal Reclaim Loop',
    domain: 'Energy',
    summary: 'Recaptures forge waste heat to stabilize winter workshops.',
  },
  'hydro-seed-vault': {
    title: 'Hydroponic Seed Vault',
    domain: 'Agriculture',
    summary: 'Preserves high-yield frontier cultivars against cold snaps.',
  },
  'modular-triage-kit': {
    title: 'Modular Field Triage Kit',
    domain: 'Medicine',
    summary: 'Standardizes sterile splint and salve kits for faster recovery.',
  },
  'bastion-optic-relay': {
    title: 'Perimeter Optic Relay',
    domain: 'Defense',
    summary: 'Links watchtower mirrors for earlier flank raid warnings.',
  },
  'alloy-loom-press': {
    title: 'Composite Alloy Press',
    domain: 'Industry',
    summary: 'Tempers lighter workshop tools from reclaimed frontier scrap.',
  },
  'civic-archive-press': {
    title: 'Colony Chronicle Press',
    domain: 'Civic',
    summary: 'Prints apprenticeship primers and settlement histories for students.',
  },
};

const WAVE44_DYNASTY_KEYWORD_RE =
  /\b(wedding|weddings|marri(?:age|ed)|spouse|house\s+[A-Z]|schooling|school|graduat(?:ed|ion)|apprentice(?:ship)?|dynasty|heir|child(?:ren)?|mentor(?:ed|ship)?|family|household)\b/i;

const WAVE44_INNOVATION_KEYWORD_RE =
  /\b(innovation|innovations|breakthrough|proposal|r&d|research\s+doctrine|frontier\s+doctrine|prototype|blueprint\s+proposal)\b/i;

function normalizeWave44Category(
  category: Wave44AiMindInnovCategory | string | undefined
): Wave44AiMindInnovCategory {
  if (
    category === 'council' ||
    category === 'innovations' ||
    category === 'dynasty' ||
    category === 'all'
  ) {
    return category;
  }
  return 'all';
}

function titleCaseWave44Words(text: string): string {
  return text
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      if (word.toUpperCase() === 'R&D' || word.toUpperCase() === 'AI') return word.toUpperCase();
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

function cleanWave44Text(raw: unknown, fallback = ''): string {
  return sanitizeWave54AiMindText(raw, fallback);
}

function humanizeWave44Identifier(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  const catalogHit = WAVE44_INNOVATION_CATALOG_LOOKUP[trimmed.toLowerCase()];
  if (catalogHit) return catalogHit.title;
  const spaced = trimmed.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return cleanWave44Text(titleCaseWave44Words(spaced), fallback);
}

function formatWave44Domain(rawDomain: unknown, innovationId: string): string {
  const catalogHit = WAVE44_INNOVATION_CATALOG_LOOKUP[innovationId.toLowerCase()];
  if (typeof rawDomain === 'string' && rawDomain.trim()) {
    return humanizeWave44Identifier(rawDomain, catalogHit?.domain ?? 'Frontier');
  }
  return catalogHit?.domain ?? 'Frontier';
}

function parseWave44DynastyInnovPayload(state: Wave44StateLike | null): Record<string, unknown> | null {
  if (!state) return null;
  const raw = state.livingExpansion?.dynastyInnov ?? state.wave43DynastyInnov;
  if (!raw) return null;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }
  return typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
}

function readWave44Number(obj: Record<string, unknown>, keys: readonly string[], fallback: number): number {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
  }
  return fallback;
}

function resolveWave44PawnName(state: Wave44StateLike | null, rawNameOrId: unknown, fallback: string): string {
  if (typeof rawNameOrId !== 'string' || !rawNameOrId.trim()) return fallback;
  const trimmed = rawNameOrId.trim();
  const pawns = Array.isArray(state?.pawns) ? state.pawns : [];
  const match = pawns.find((p) => p?.id === trimmed);
  if (match?.name) {
    return cleanWave44Text(match.name, fallback);
  }
  if (/^(?:w\d+_col_\d+|pawn_\d+|col_\d+)$/i.test(trimmed)) {
    return fallback;
  }
  return cleanWave44Text(trimmed, fallback);
}

function normalizeWave44InnovationStatus(
  rawStatus: unknown,
  progressPct: number
): 'proposed' | 'active' | 'completed' {
  if (rawStatus === 2 || rawStatus === 'completed' || rawStatus === 'done' || progressPct >= 100) {
    return 'completed';
  }
  if (
    rawStatus === 1 ||
    rawStatus === 'in_progress' ||
    rawStatus === 'active' ||
    rawStatus === 'funded' ||
    progressPct > 0
  ) {
    return 'active';
  }
  return 'proposed';
}

function normalizeWave44ChildStageLabel(rawStage: unknown, schoolingPct: number): string {
  if (rawStage === 3 || rawStage === 'young_adult') return 'Young Adult';
  if (rawStage === 2 || rawStage === 'apprentice') return 'Apprentice';
  if (rawStage === 1 || rawStage === 'child') return 'Child';
  if (rawStage === 0 || rawStage === 'infant') return 'Infant';
  if (schoolingPct >= 100) return 'Young Adult';
  if (schoolingPct >= 60) return 'Apprentice';
  return 'Child';
}

/**
 * Pure zero-mutation Wave 44 view-model builder passively reading
 * `livingExpansion.dynastyInnov` and `aiThoughtStream`.
 * Safe on null, undefined, deeply frozen, or legacy GameState snapshots.
 */
export function buildWave44AiMindInnovViewModel(
  state: GameState | Wave44StateLike | null | undefined,
  activeCategory: Wave44AiMindInnovCategory = 'all',
  streamOverride?: AiMindStreamState | null
): Wave44AiMindInnovViewModel {
  const category = normalizeWave44Category(activeCategory);
  const s = (state ?? null) as Wave44StateLike | null;
  const safeDay = Math.max(1, Math.floor(typeof s?.day === 'number' && Number.isFinite(s.day) ? s.day : 1));
  const rawDynasty = parseWave44DynastyInnovPayload(s);
  const resolvedStream =
    streamOverride ??
    s?.livingExpansion?.aiMindStream ??
    s?.livingExpansion?.aiThoughtStream ??
    s?.aiMindStream ??
    s?.aiThoughtStream ??
    null;

  const innovations: Wave44InnovationItemView[] = [];
  const allEntries: Wave44StreamEntryView[] = [];
  let sortSeq = 1;
  let weddingCount = 0;
  let graduationCount = 0;
  let schoolingCount = 0;
  let debateCount = 0;

  // 1. Passively read Colony Innovations from livingExpansion.dynastyInnov (compact or rich format)
  const rawInnovations = Array.isArray(rawDynasty?.innovations)
    ? (rawDynasty.innovations as unknown[])
    : Array.isArray(rawDynasty?.i)
      ? (rawDynasty.i as unknown[])
      : Array.isArray(rawDynasty?.proposals)
        ? (rawDynasty.proposals as unknown[])
        : [];

  for (let idx = 0; idx < rawInnovations.length; idx++) {
    const item = rawInnovations[idx];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const rawId = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `innovation-${idx + 1}`;
    const catalogHit = WAVE44_INNOVATION_CATALOG_LOOKUP[rawId.toLowerCase()];
    const progressPct = Math.max(
      0,
      Math.min(100, Math.round(readWave44Number(rec, ['progressPct', 'pr', 'progress'], 0)))
    );
    const status = normalizeWave44InnovationStatus(rec.status ?? rec.st, progressPct);
    const statusLabel: Wave44InnovationItemView['statusLabel'] =
      status === 'completed' ? 'Completed' : status === 'active' ? 'In R&D' : 'Proposed';
    const title =
      typeof rec.title === 'string' && rec.title.trim()
        ? cleanWave44Text(rec.title, catalogHit?.title ?? 'Colony Innovation')
        : typeof rec.name === 'string' && rec.name.trim()
          ? cleanWave44Text(rec.name, catalogHit?.title ?? 'Colony Innovation')
          : catalogHit?.title ?? humanizeWave44Identifier(rawId, 'Colony Innovation');
    const domain = formatWave44Domain(rec.domain, rawId);
    const proposerName = resolveWave44PawnName(
      s,
      rec.proposerName ?? rec.pn ?? rec.proposerId ?? rec.pid,
      'Colony Scholar'
    );
    const summaryText = cleanWave44Text(
      rec.summary ?? rec.expectedModifier ?? catalogHit?.summary ?? '',
      `${domain} initiative proposed by ${proposerName}.`
    );
    const proposedDay = Math.max(
      1,
      Math.floor(readWave44Number(rec, ['proposedDay', 'd', 'day'], safeDay))
    );
    const rawBreakthroughDay = readWave44Number(rec, ['breakthroughDay', 'bd'], -1);
    const breakthroughDay = rawBreakthroughDay > 0 ? Math.floor(rawBreakthroughDay) : null;

    const innovView: Wave44InnovationItemView = {
      id: rawId,
      title,
      domain,
      status,
      statusLabel,
      progressPct: status === 'completed' ? 100 : progressPct,
      proposerName,
      summary: summaryText,
      proposedDay,
      breakthroughDay,
    };
    innovations.push(innovView);

    const eventDay = breakthroughDay ?? proposedDay;
    allEntries.push({
      id: `w44-innov-${rawId}-${idx}`,
      category: 'innovations',
      categoryLabel: 'Innovations',
      kind: 'innovation',
      kindLabel: statusLabel,
      day: eventDay,
      timestamp: `Day ${eventDay}`,
      actorName: proposerName,
      headline: `${title} (${domain}) — ${innovView.progressPct}% R&D`,
      detail: summaryText,
      progressPct: innovView.progressPct,
      domainLabel: domain,
      sortOrder: eventDay * 1000 + sortSeq++,
    });
  }

  // 2. Passively read Dynasty Weddings & Schooling Graduations from livingExpansion.dynastyInnov
  const rawMarriages = Array.isArray(rawDynasty?.marriages)
    ? (rawDynasty.marriages as unknown[])
    : Array.isArray(rawDynasty?.m)
      ? (rawDynasty.m as unknown[])
      : Array.isArray(rawDynasty?.couples)
        ? (rawDynasty.couples as unknown[])
        : [];

  for (let idx = 0; idx < rawMarriages.length; idx++) {
    const item = rawMarriages[idx];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const partnerA = resolveWave44PawnName(
      s,
      rec.spouseAName ?? rec.partnerAName ?? rec.an ?? rec.spouseAId ?? rec.partnerAId ?? rec.a,
      'Settler'
    );
    const partnerB = resolveWave44PawnName(
      s,
      rec.spouseBName ?? rec.partnerBName ?? rec.bn ?? rec.spouseBId ?? rec.partnerBId ?? rec.b,
      'Partner'
    );
    const weddingDay = Math.max(
      1,
      Math.floor(readWave44Number(rec, ['weddingDay', 'marriedDay', 'd', 'day'], safeDay))
    );
    const houseName = cleanWave44Text(
      rec.houseName ?? rec.h ?? '',
      `House ${partnerA.split(' ').pop() ?? 'Frontier'}`
    );
    const venue = cleanWave44Text(rec.venue ?? rec.v ?? '', '');
    weddingCount++;

    allEntries.push({
      id: `w44-wedding-${idx}`,
      category: 'dynasty',
      categoryLabel: 'Dynasty',
      kind: 'wedding',
      kindLabel: 'Wedding',
      day: weddingDay,
      timestamp: `Day ${weddingDay}`,
      actorName: `${partnerA} & ${partnerB}`,
      headline: `${partnerA} and ${partnerB} celebrated their wedding`,
      detail: venue
        ? `Founded ${houseName} at ${venue}.`
        : `Founded ${houseName} as a colony household.`,
      progressPct: null,
      domainLabel: null,
      sortOrder: weddingDay * 1000 + sortSeq++,
    });
  }

  const rawChildren = Array.isArray(rawDynasty?.children)
    ? (rawDynasty.children as unknown[])
    : Array.isArray(rawDynasty?.c)
      ? (rawDynasty.c as unknown[])
      : Array.isArray(rawDynasty?.youth)
        ? (rawDynasty.youth as unknown[])
        : [];

  for (let idx = 0; idx < rawChildren.length; idx++) {
    const item = rawChildren[idx];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const childName = cleanWave44Text(rec.name ?? rec.n ?? '', `Youth ${idx + 1}`);
    const schoolingPct = Math.max(
      0,
      Math.min(100, Math.round(readWave44Number(rec, ['schoolingPct', 'sc', 'schooling', 'progressPct'], 0)))
    );
    const stageLabel = normalizeWave44ChildStageLabel(rec.stage ?? rec.lifeStage ?? rec.st, schoolingPct);
    const mentorName = resolveWave44PawnName(s, rec.mentorName ?? rec.mn ?? rec.mentorId ?? rec.m, '');
    const rawGradDay = readWave44Number(rec, ['graduatedDay', 'gd'], -1);
    const graduatedDay = rawGradDay > 0 ? Math.floor(rawGradDay) : null;
    const isGraduated = graduatedDay !== null || schoolingPct >= 100 || stageLabel === 'Young Adult';
    const rawTraits = Array.isArray(rec.inheritedTraits)
      ? rec.inheritedTraits
      : Array.isArray(rec.traits)
        ? rec.traits
        : typeof rec.inheritedTrait === 'string' && rec.inheritedTrait.trim()
          ? [rec.inheritedTrait]
          : typeof rec.tr === 'string' && rec.tr.trim()
            ? [rec.tr]
            : [];
    const traitLabel = rawTraits
      .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      .slice(0, 2)
      .map((t) => cleanWave44Text(t, 'Resilient'))
      .join(', ');

    const eventDay = graduatedDay ?? safeDay;
    if (isGraduated) {
      graduationCount++;
    } else {
      schoolingCount++;
    }

    allEntries.push({
      id: `w44-child-${idx}`,
      category: 'dynasty',
      categoryLabel: 'Dynasty',
      kind: isGraduated ? 'graduation' : 'schooling',
      kindLabel: isGraduated ? 'Graduation' : 'Schooling',
      day: eventDay,
      timestamp: `Day ${eventDay}`,
      actorName: childName,
      headline: isGraduated
        ? `${childName} graduated colony schooling as a ${stageLabel}`
        : `${childName} (${stageLabel}) reached ${schoolingPct}% schooling`,
      detail: [
        mentorName ? `Mentor: ${mentorName}.` : 'Guided by colony elders.',
        traitLabel ? `Traits: ${traitLabel}.` : '',
      ]
        .filter(Boolean)
        .join(' '),
      progressPct: schoolingPct,
      domainLabel: null,
      sortOrder: eventDay * 1000 + sortSeq++,
    });
  }

  // 3. Passively read AI Thought Stream (Innovations, Dynasty thoughts, and Leader/Crew Council debates)
  const filteredStream = filterAiMindStream(resolvedStream, {});
  for (const thought of filteredStream.thoughts) {
    const decisionText = cleanWave44Text(thought.decision, 'Evaluated colony priority');
    const situationText = cleanWave44Text(thought.situation, '');
    const actionText = cleanWave44Text(thought.actionTaken, '');
    const combinedText = `${decisionText} ${situationText} ${actionText}`;
    const actorName = cleanWave44Text(thought.actorName, formatActorRoleLabel(thought.actorRole));
    const isDynasty = WAVE44_DYNASTY_KEYWORD_RE.test(combinedText);
    const isInnovation =
      thought.category === 'innovation' ||
      thought.category === 'research' ||
      WAVE44_INNOVATION_KEYWORD_RE.test(combinedText);

    const entryCategory: Exclude<Wave44AiMindInnovCategory, 'all'> = isDynasty
      ? 'dynasty'
      : isInnovation
        ? 'innovations'
        : 'council';

    if (entryCategory === 'council') debateCount++;

    allEntries.push({
      id: `w44-thought-${thought.id}`,
      category: entryCategory,
      categoryLabel:
        entryCategory === 'dynasty'
          ? 'Dynasty'
          : entryCategory === 'innovations'
            ? 'Innovations'
            : 'Council',
      kind: entryCategory === 'innovations' ? 'innovation' : 'decision',
      kindLabel:
        entryCategory === 'dynasty'
          ? 'Dynasty Thought'
          : entryCategory === 'innovations'
            ? 'R&D Thought'
            : 'Leader Decision',
      day: thought.day,
      timestamp: formatAiTimestamp(thought.day, thought.hour),
      actorName,
      headline: decisionText,
      detail: actionText || situationText || 'Logged by the colony council.',
      progressPct: null,
      domainLabel: entryCategory === 'innovations' ? formatCategoryLabel(thought.category) : null,
      sortOrder: thought.day * 1000 + Math.round(thought.hour * 10) + thought.id,
    });
  }

  for (const turn of filteredStream.dialogues) {
    const speakerName = cleanWave44Text(turn.speakerName, 'Colonist');
    const targetName = cleanWave44Text(turn.targetName, 'Leader AI');
    const messageText = cleanWave44Text(turn.message, '');
    const intentLabel = formatDialogueIntentLabel(turn.intent);
    const isDynasty = WAVE44_DYNASTY_KEYWORD_RE.test(messageText);
    const isInnovation = WAVE44_INNOVATION_KEYWORD_RE.test(messageText);

    const entryCategory: Exclude<Wave44AiMindInnovCategory, 'all'> = isDynasty
      ? 'dynasty'
      : isInnovation
        ? 'innovations'
        : 'council';

    debateCount++;

    allEntries.push({
      id: `w44-dialogue-${turn.id}`,
      category: entryCategory,
      categoryLabel:
        entryCategory === 'dynasty'
          ? 'Dynasty'
          : entryCategory === 'innovations'
            ? 'Innovations'
            : 'Council',
      kind: 'debate',
      kindLabel: `${intentLabel} Debate`,
      day: turn.day,
      timestamp: formatAiTimestamp(turn.day, turn.hour),
      actorName: `${speakerName} -> ${targetName}`,
      headline: `${speakerName} (${intentLabel}) to ${targetName}`,
      detail: messageText || 'Exchanged colony council input.',
      progressPct: null,
      domainLabel: null,
      sortOrder: turn.day * 1000 + Math.round(turn.hour * 10) + turn.id,
    });
  }

  allEntries.sort((a, b) => b.sortOrder - a.sortOrder || a.id.localeCompare(b.id));

  const councilEntries = allEntries.filter((entry) => entry.category === 'council');
  const innovationEntries = allEntries.filter((entry) => entry.category === 'innovations');
  const dynastyEntries = allEntries.filter((entry) => entry.category === 'dynasty');

  const counts = {
    all: allEntries.length,
    council: councilEntries.length,
    innovations: innovationEntries.length,
    dynasty: dynastyEntries.length,
  };

  const categoryChips: Wave44CategoryChipView[] = [
    { id: 'all', label: 'All', count: counts.all },
    { id: 'council', label: 'Council', count: counts.council },
    { id: 'innovations', label: 'Innovations', count: counts.innovations },
    { id: 'dynasty', label: 'Dynasty', count: counts.dynasty },
  ];

  const activeOrProposedInnovations = innovations.filter(
    (item) => item.status === 'active' || item.status === 'proposed'
  );
  const completedInnovationsCount = innovations.filter((item) => item.status === 'completed').length;

  const visibleEntries =
    category === 'all'
      ? allEntries
      : allEntries.filter((entry) => entry.category === category);

  const emptyStateMessage =
    category === 'innovations'
      ? 'No active or proposed colony innovations yet. Frontier R&D proposals appear once colonists pitch new ideas.'
      : category === 'dynasty'
        ? 'No dynasty weddings or schooling milestones recorded yet. Family milestones will appear here as households grow.'
        : category === 'council'
          ? 'No Leader or Crew council debates logged yet. Specialists and leaders will coordinate here as colony needs evolve.'
          : 'No innovation or dynasty debate entries logged yet. Live R&D progress, weddings, graduations, and council debates will appear here.';

  return {
    activeCategory: category,
    categoryChips,
    counts,
    innovations,
    activeOrProposedInnovations,
    dynastyHighlights: dynastyEntries,
    councilDebates: councilEntries,
    allEntries,
    visibleEntries,
    summary: {
      totalInnovations: innovations.length,
      activeOrProposedCount: activeOrProposedInnovations.length,
      completedInnovationsCount,
      weddingCount,
      graduationCount,
      schoolingCount,
      debateCount,
      hasAnyData: counts.all > 0 || innovations.length > 0,
    },
    emptyStateMessage,
  };
}

// ============================================================================
// Wave 54 Track 2 — Mobile AI Mind Stream Clarity & Living-World Readability
// ============================================================================

export type Wave54AiMindClarityCategory =
  | 'all'
  | 'leader'
  | 'crew'
  | 'geopolitics'
  | 'festivals_kids'
  | 'alien_tech';

export type Wave54SpeakerBadge =
  | 'Leader AI'
  | 'Crew Dialogue'
  | 'Colony Steward'
  | 'Diplomatic Envoy';

export interface Wave54ClarityCategoryChip {
  id: Wave54AiMindClarityCategory;
  label: 'All' | 'Leader' | 'Crew' | 'Geopolitics' | 'Festivals & Kids' | 'Alien & Tech';
  count: number;
}

export interface Wave54AiMindClarityEntryView {
  id: string;
  day: number;
  timestamp: string;
  speakerName: string;
  speakerBadge: Wave54SpeakerBadge;
  primaryCategory: Exclude<Wave54AiMindClarityCategory, 'all'>;
  categories: Exclude<Wave54AiMindClarityCategory, 'all'>[];
  categoryLabel: 'Leader' | 'Crew' | 'Geopolitics' | 'Festivals & Kids' | 'Alien & Tech';
  headline: string;
  whyDecided: string;
  actionSummary: string;
  kind: 'decision' | 'dialogue' | 'world_event';
  sortOrder: number;
}

export interface Wave54AiMindClaritySummary {
  activeCategory: Wave54AiMindClarityCategory;
  categoryChips: Wave54ClarityCategoryChip[];
  counts: {
    all: number;
    leader: number;
    crew: number;
    geopolitics: number;
    festivals_kids: number;
    alien_tech: number;
  };
  entries: Wave54AiMindClarityEntryView[];
  visibleEntries: Wave54AiMindClarityEntryView[];
  speakerBadgeCounts: Record<Wave54SpeakerBadge, number>;
  hasAnyData: boolean;
  emptyStateMessage: string;
}

export type Wave54ClarityEntriesInput =
  | AiMindStreamState
  | readonly (
      | AiThoughtEntry
      | InterAiDialogueTurn
      | AiMindDecisionCardView
      | AiMindDialogueBubbleView
      | Wave44StreamEntryView
      | Record<string, unknown>
    )[]
  | null
  | undefined;

const WAVE54_TOKEN_LABELS: Readonly<Record<string, string>> = {
  convene_peace_summit: 'Peace Summit',
  counter_crusade_envoy: 'Counter-Crusade Envoy',
  found_daughter_colony: 'Daughter Colony',
  reinforce_daughter_colony: 'Reinforce Daughter Colony',
  xeno_forge: 'Xeno-Forge',
  xeno_lab: 'Xeno-Decoding Lab',
  android_cradle: 'Android Ascension Cradle',
  synth_kitchen: 'Molecular Synth-Kitchen',
  zero_point_gen: 'Zero-Point Reactor',
  bio_alloy_wall: 'Bio-Alloy Citadel Wall',
  dream_dome: 'Holographic Dream-Dome',
  grav_pad: 'Anti-Grav Skimmer Pad',
  phase_gate: 'Phase-Gate Teleporter',
  host_town_festival: 'Town Festival',
  sponsor_schoolhouse_fest: 'Schoolhouse Festival',
  sponsor_schooling: 'Apprentice Schooling',
  school_desk: 'Schoolhouse',
  commission_alien_forge: 'Xeno-Forge Commission',
  expand_city_avenues: 'City Avenues',
  fund_innovation: 'Colony Innovation',
  propose_frontier_doctrine: 'Frontier Doctrine',
  iron_crown_dominion: 'Iron Crown Dominion',
  solstice_synod: 'Solstice Synod',
  ashen_freehold: 'Ashen Freehold',
  emerald_covenant: 'Emerald Covenant',
  cyber_archon_cult: 'Cyber-Archon Cult',
  pay_tribute: 'Pay Tribute',
  summit_parley: 'Summit Parley',
  defy_crusade: 'Defy Crusade',
  spring_blossom_fair: 'Spring Blossom Fair',
  midsummer_harvest_revel: 'Mid-Summer Harvest Revel',
  autumn_lantern_parade: 'Autumn Lantern Parade',
  winter_hearth_solstice: 'Winter Hearth Solstice',
  grand_wedding_banquet: 'Grand Wedding Banquet',
  schoolhouse_graduation_feast: 'Schoolhouse Graduation Feast',
  alien_tech_exhibition: 'Alien Tech Exhibition',
  mining_outpost: 'Deep-Vein Mining Outpost',
  agrarian_breadbasket: 'River-Valley Breadbasket',
  xeno_research_citadel: 'Xeno-Research Outpost',
  verdant_gaia: 'Verdant Gaia-IV',
  crystalline_forge: 'Crystalline Forge-IX',
  archon_relic_world: 'Archon Prime',
  crimson_frontier: 'Crimson Frontier',
  xeno_drive_gravship: 'Xeno-Drive Gravship',
  modular_starship: 'Modular Starship',
  dual_fleet: 'Dual Interstellar Fleet',
  alien_ascension: 'Alien Ascension',
  offworld_voyage: 'Off-World Voyage',
  masterwork_craft: 'Masterwork Craft',
  battle_valor: 'Battle Valor',
  under_raid: 'Under Raid',
  leader_ai: 'Leader AI',
  crew_ai: 'Crew Dialogue',
  tactical_brain: 'Colony Brain',
  llm_live: 'Live LLM',
  dynamic_storyteller_director: 'Colony Storyteller',
  geopolitics_council_ai: 'Diplomatic Envoy',
  foreign_envoy_ai: 'Diplomatic Envoy',
  colony_steward: 'Colony Steward',
  alien_crash_rumor: 'Alien Crash Rumor',
  harvest_miracle_festival: 'Harvest Miracle Festival',
  rival_envoy_ultimatum: 'Rival Envoy Ultimatum',
  dispatch_scouts: 'Dispatch Scouts',
  verify_via_traders: 'Verify via Traders',
  throw_grand_festival: 'Host Grand Festival',
  quick_learner: 'Quick Learner',
  iron_willed: 'Iron-Willed',
  young_adult: 'Young Adult',
};

const WAVE54_GEOPOLITICS_RE =
  /\b(geopolitic|crusade|ultimatum|peace\s+summit|summit|parley|envoy|diploma|rival\s+empire|iron\s+crown|solstice\s+synod|ashen\s+freehold|emerald\s+covenant|cyber-archon|coalition|treaty|tribute|bloc|daughter\s+colon|outpost\s+raid|reinforce\s+daughter|missionary|trade\s+pact|foreign)\b/i;

const WAVE54_FESTIVALS_KIDS_RE =
  /\b(festival|blossom\s+fair|harvest\s+revel|lantern\s+parade|hearth\s+solstice|wedding|banquet|graduation|schoolhouse|schooling|school|apprentice|child(?:ren)?|kid|kids|youth|mentor|memoir|memorial|dynasty|family|ceremony|celebrat|feast)\b/i;

const WAVE54_ALIEN_TECH_RE =
  /\b(alien|xeno|xeno-forge|xeno-decoding|xeno-research|xeno-drive|android|ascension|zero-point|bio-alloy|dream-dome|phase-gate|skimmer|gravship|starship|exoplanet|verdant\s+gaia|crystalline\s+forge|archon\s+prime|crimson\s+frontier|off-world|world\s*#\d+|blueprint|salvage|innovation|r&d|research|tech\b|prototype|bionic|cybernetic|breakthrough)\b/i;

const WAVE54_CATEGORY_LABELS: Readonly<
  Record<Exclude<Wave54AiMindClarityCategory, 'all'>, Wave54AiMindClarityEntryView['categoryLabel']>
> = {
  leader: 'Leader',
  crew: 'Crew',
  geopolitics: 'Geopolitics',
  festivals_kids: 'Festivals & Kids',
  alien_tech: 'Alien & Tech',
};

export function sanitizeWave54AiMindText(raw: unknown, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;

  // Replace explicit Wave 48-53 snake_case IDs BEFORE generic humanizer so exact domain labels win
  const withExplicit = trimmed.replace(/\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/gi, (token) => {
    const lower = token.toLowerCase();
    const mapped = WAVE54_TOKEN_LABELS[lower];
    if (mapped) return mapped;
    if (/^(?:w\d+_col_\d+|pawn_\d+|col_\d+)$/i.test(lower)) return 'Colonist';
    return token;
  });

  const base = sanitizeHumanDisplayText(withExplicit);
  const deSnaked = base.replace(/\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/gi, (token) => {
    const lower = token.toLowerCase();
    const mapped = WAVE54_TOKEN_LABELS[lower];
    if (mapped) return mapped;
    const cleaned = lower
      .replace(/^w\d+_col_\d+$/i, 'Colonist')
      .replace(/^pawn_\d+$/i, 'Colonist')
      .replace(/^col_\d+$/i, 'Colonist')
      .replace(/_/g, ' ');
    return titleCaseWave44Words(cleaned);
  });

  const normalized = deSnaked
    .replace(/\bXeno Forge\b/g, 'Xeno-Forge')
    .replace(/\bSchool Desk\b/g, 'Schoolhouse')
    .replace(/\s+/g, ' ')
    .trim();
  return normalized || fallback;
}

function normalizeWave54ClarityCategory(
  category: Wave54AiMindClarityCategory | string | undefined
): Wave54AiMindClarityCategory {
  if (
    category === 'leader' ||
    category === 'crew' ||
    category === 'geopolitics' ||
    category === 'festivals_kids' ||
    category === 'alien_tech' ||
    category === 'all'
  ) {
    return category;
  }
  return 'all';
}

function resolveWave54SpeakerBadge(opts: {
  actorId?: string;
  actorRole?: string;
  actorName?: string;
  kind?: 'decision' | 'dialogue' | 'world_event';
  category?: string;
}): Wave54SpeakerBadge {
  const id = (opts.actorId ?? '').toLowerCase();
  const role = (opts.actorRole ?? '').toLowerCase();
  const name = (opts.actorName ?? '').toLowerCase();
  const combined = `${id} ${role} ${name}`;

  if (
    /\b(envoy|diplomat|ambassador|geopolitics|foreign)\b/.test(combined) ||
    id.includes('geopolitics') ||
    id.includes('envoy')
  ) {
    return 'Diplomatic Envoy';
  }
  if (isLeaderIdentity(id, role) || /\b(mayor|commander|governor)\b/.test(role)) {
    return 'Leader AI';
  }
  if (
    /\b(steward|quartermaster|director|storyteller|architect|civic|chronicler)\b/.test(combined) ||
    id.includes('steward') ||
    id.includes('storyteller')
  ) {
    return 'Colony Steward';
  }
  if (opts.kind === 'dialogue') {
    return 'Crew Dialogue';
  }
  if (opts.category === 'diplomacy') {
    return 'Diplomatic Envoy';
  }
  if (opts.kind === 'world_event') {
    return 'Colony Steward';
  }
  return 'Crew Dialogue';
}

function buildWave54CompactWhyDecided(opts: {
  situation?: string;
  chosenLabel?: string;
  chosenScore?: number;
  rejectedReason?: string;
  decision?: string;
  actionTaken?: string;
  message?: string;
  intentLabel?: string;
  fallback?: string;
}): string {
  const clampLine = (text: string): string => {
    const clean = sanitizeWave54AiMindText(text).replace(/\s+/g, ' ').trim();
    if (clean.length <= 120) return clean;
    return clean.slice(0, 119).trimEnd() + '…';
  };

  if (opts.situation && opts.situation.trim().length > 0) {
    const base = clampLine(opts.situation);
    if (opts.rejectedReason && base.length < 78) {
      const rej = sanitizeWave54AiMindText(opts.rejectedReason);
      if (rej && !base.toLowerCase().includes(rej.toLowerCase())) {
        return clampLine(`${base} (${rej})`);
      }
    }
    return base;
  }

  if (opts.chosenLabel && opts.chosenLabel.trim().length > 0) {
    const scorePart = typeof opts.chosenScore === 'number' ? ` (score ${Math.round(opts.chosenScore)})` : '';
    return clampLine(`Selected ${opts.chosenLabel}${scorePart} for current colony conditions.`);
  }

  if (opts.message && opts.message.trim().length > 0) {
    const prefix = opts.intentLabel ? `${opts.intentLabel}: ` : '';
    return clampLine(`${prefix}${opts.message}`);
  }

  if (opts.actionTaken && opts.actionTaken.trim().length > 0) {
    return clampLine(opts.actionTaken);
  }

  if (opts.decision && opts.decision.trim().length > 0) {
    return clampLine(opts.decision);
  }

  return clampLine(opts.fallback || 'Evaluated colony priorities from live settlement telemetry.');
}

function classifyWave54ClarityCategories(opts: {
  speakerBadge: Wave54SpeakerBadge;
  kind: 'decision' | 'dialogue' | 'world_event';
  rawCategory?: string;
  text: string;
}): {
  primaryCategory: Exclude<Wave54AiMindClarityCategory, 'all'>;
  categories: Exclude<Wave54AiMindClarityCategory, 'all'>[];
} {
  const categories = new Set<Exclude<Wave54AiMindClarityCategory, 'all'>>();
  const rawCat = (opts.rawCategory ?? '').toLowerCase();
  const isGeopolitics =
    rawCat === 'diplomacy' ||
    opts.speakerBadge === 'Diplomatic Envoy' ||
    WAVE54_GEOPOLITICS_RE.test(opts.text);
  const isFestivalsKids = WAVE54_FESTIVALS_KIDS_RE.test(opts.text);
  const isAlienTech =
    rawCat === 'innovation' ||
    rawCat === 'research' ||
    WAVE54_ALIEN_TECH_RE.test(opts.text);

  if (opts.speakerBadge === 'Leader AI') {
    categories.add('leader');
  } else if (opts.speakerBadge === 'Crew Dialogue' || opts.kind === 'dialogue') {
    categories.add('crew');
  }

  if (isGeopolitics) categories.add('geopolitics');
  if (isFestivalsKids) categories.add('festivals_kids');
  if (isAlienTech) categories.add('alien_tech');

  if (categories.size === 0) {
    categories.add(opts.speakerBadge === 'Leader AI' ? 'leader' : 'crew');
  }

  // Primary category highlights the most specific living-world domain first, else actor lens
  const primaryCategory: Exclude<Wave54AiMindClarityCategory, 'all'> = isGeopolitics
    ? 'geopolitics'
    : isFestivalsKids
      ? 'festivals_kids'
      : isAlienTech
        ? 'alien_tech'
        : opts.speakerBadge === 'Leader AI'
          ? 'leader'
          : 'crew';

  return {
    primaryCategory,
    categories: Array.from(categories),
  };
}

function decodeWave54RivalGeopoliticsPassive(raw: unknown): RivalGeopoliticsState | null {
  if (!raw) return null;
  try {
    if (typeof raw === 'string') {
      return raw.trim().startsWith('{') ? deserializeRivalGeopolitics(raw) : null;
    }
    if (typeof raw !== 'object' || Array.isArray(raw)) return null;
    const obj = raw as Record<string, unknown>;
    if ('p' in obj && obj.p !== undefined) {
      const inner = typeof obj.p === 'string' ? obj.p : JSON.stringify(obj.p);
      return deserializeRivalGeopolitics(inner);
    }
    if (Array.isArray(obj.e) && Array.isArray(obj.st)) {
      return deserializeRivalGeopolitics(JSON.stringify(obj));
    }
    if (Array.isArray(obj.empires) && Array.isArray(obj.blocs)) {
      return obj as unknown as RivalGeopoliticsState;
    }
    return null;
  } catch {
    return null;
  }
}

function decodeWave54TownMemoirsPassive(raw: unknown): LivingTownMemoirsState | null {
  if (!raw) return null;
  try {
    if (typeof raw === 'string') {
      return raw.trim().startsWith('{') ? deserializeLivingTownMemoirs(raw) : null;
    }
    if (typeof raw !== 'object' || Array.isArray(raw)) return null;
    const obj = raw as Record<string, unknown>;
    if ('p' in obj && obj.p !== undefined) {
      const inner = typeof obj.p === 'string' ? obj.p : JSON.stringify(obj.p);
      return deserializeLivingTownMemoirs(inner);
    }
    if (Array.isArray(obj.st) && (Array.isArray(obj.lm) || Array.isArray(obj.mh))) {
      return deserializeLivingTownMemoirs(JSON.stringify(obj));
    }
    if ('activeFestival' in obj || Array.isArray(obj.livingMemoirs)) {
      return obj as unknown as LivingTownMemoirsState;
    }
    return null;
  } catch {
    return null;
  }
}

function decodeWave54OffworldPassive(raw: unknown): OffworldMigrationState | null {
  if (!raw) return null;
  try {
    if (typeof raw === 'string') {
      return raw.trim().startsWith('{') ? deserializeOffworldMigration(raw) : null;
    }
    if (typeof raw !== 'object' || Array.isArray(raw)) return null;
    const obj = raw as Record<string, unknown>;
    if ('p' in obj && obj.p !== undefined) {
      const inner = typeof obj.p === 'string' ? obj.p : JSON.stringify(obj.p);
      return deserializeOffworldMigration(inner);
    }
    if (Array.isArray(obj.dc) && Array.isArray(obj.st)) {
      return deserializeOffworldMigration(JSON.stringify(obj));
    }
    if (Array.isArray(obj.daughterColonies)) {
      return obj as unknown as OffworldMigrationState;
    }
    return null;
  } catch {
    return null;
  }
}

function decodeWave54AlienAscensionPassive(raw: unknown): AlienTechAscensionState | null {
  if (!raw) return null;
  try {
    if (typeof raw === 'string') {
      return raw.trim().startsWith('{') ? deserializeAlienTechAscension(raw) : null;
    }
    if (typeof raw !== 'object' || Array.isArray(raw)) return null;
    const obj = raw as Record<string, unknown>;
    if ('p' in obj && obj.p !== undefined) {
      const inner = typeof obj.p === 'string' ? obj.p : JSON.stringify(obj.p);
      return deserializeAlienTechAscension(inner);
    }
    if (typeof obj.v === 'number' && ('sv' in obj || 'u' in obj || 'an' in obj)) {
      return deserializeAlienTechAscension(JSON.stringify(obj));
    }
    if (Array.isArray(obj.unlockedTechs) && Array.isArray(obj.androids)) {
      return obj as unknown as AlienTechAscensionState;
    }
    return null;
  } catch {
    return null;
  }
}

function speakerBadgeClasses(badge: Wave54SpeakerBadge): string {
  switch (badge) {
    case 'Leader AI':
      return 'bg-emerald-500/20 border-emerald-400/55 text-emerald-200';
    case 'Diplomatic Envoy':
      return 'bg-cyan-500/20 border-cyan-400/55 text-cyan-200';
    case 'Colony Steward':
      return 'bg-amber-500/20 border-amber-400/55 text-amber-200';
    case 'Crew Dialogue':
    default:
      return 'bg-sky-500/20 border-sky-400/55 text-sky-200';
  }
}

/**
 * Pure zero-mutation Wave 54 AI Mind Clarity summary builder.
 * Provides crystal-clear mobile readability across Wave 48-53 living-world AI decisions
 * with category filter chips (All, Leader, Crew, Geopolitics, Festivals & Kids, Alien & Tech),
 * plain-English speaker badges, zero raw snake_case leaks, and 1-line "Why They Decided This"
 * rationale summaries. Safe on null, undefined, legacy, or deeply frozen GameState objects.
 */
export function buildWave54AiMindClaritySummary(
  state: GameState | Wave44StateLike | null | undefined,
  entries?: Wave54ClarityEntriesInput,
  activeCategory: Wave54AiMindClarityCategory = 'all'
): Wave54AiMindClaritySummary {
  const category = normalizeWave54ClarityCategory(activeCategory);
  const s = (state ?? null) as Wave44StateLike | null;
  const safeDay = Math.max(1, Math.floor(typeof s?.day === 'number' && Number.isFinite(s.day) ? s.day : 1));
  const collected: Wave54AiMindClarityEntryView[] = [];
  let seq = 1;

  const isStreamObj = (val: unknown): val is AiMindStreamState =>
    Boolean(
      val &&
        typeof val === 'object' &&
        !Array.isArray(val) &&
        Array.isArray((val as AiMindStreamState).thoughts) &&
        Array.isArray((val as AiMindStreamState).dialogues)
    );

  const pushThought = (t: AiThoughtEntry) => {
    const speakerName = sanitizeWave54AiMindText(t.actorName, formatActorRoleLabel(t.actorRole));
    const decisionText = sanitizeWave54AiMindText(t.decision, 'Evaluated colony priority');
    const situationText = sanitizeWave54AiMindText(t.situation, '');
    const actionText = sanitizeWave54AiMindText(t.actionTaken, '');
    const outcomeText = t.outcome ? sanitizeWave54AiMindText(t.outcome, '') : '';
    const chosenOpt = Array.isArray(t.optionsConsidered)
      ? t.optionsConsidered.find((o) => o.chosen) ?? t.optionsConsidered[0]
      : undefined;
    const rejectedOpt = Array.isArray(t.optionsConsidered)
      ? t.optionsConsidered.find((o) => !o.chosen)
      : undefined;

    const speakerBadge = resolveWave54SpeakerBadge({
      actorId: t.actorId,
      actorRole: t.actorRole,
      actorName: speakerName,
      kind: 'decision',
      category: t.category,
    });
    const whyDecided = buildWave54CompactWhyDecided({
      situation: situationText,
      chosenLabel: chosenOpt?.label,
      chosenScore: chosenOpt?.score,
      rejectedReason: rejectedOpt?.rejectedReason,
      decision: decisionText,
      actionTaken: actionText,
    });
    const combined = `${decisionText} ${situationText} ${actionText} ${outcomeText} ${speakerName}`;
    const { primaryCategory, categories } = classifyWave54ClarityCategories({
      speakerBadge,
      kind: 'decision',
      rawCategory: t.category,
      text: combined,
    });

    collected.push({
      id: `w54-thought-${t.id}`,
      day: Math.max(1, Math.floor(t.day || safeDay)),
      timestamp: formatAiTimestamp(t.day || safeDay, t.hour ?? 12),
      speakerName,
      speakerBadge,
      primaryCategory,
      categories,
      categoryLabel: WAVE54_CATEGORY_LABELS[primaryCategory],
      headline: decisionText,
      whyDecided,
      actionSummary: outcomeText || actionText || decisionText,
      kind: 'decision',
      sortOrder: Math.max(1, Math.floor(t.day || safeDay)) * 10000 + Math.round((t.hour ?? 12) * 100) + t.id,
    });
  };

  const pushDialogue = (d: InterAiDialogueTurn) => {
    const speakerName = sanitizeWave54AiMindText(d.speakerName, 'Colonist');
    const targetName = sanitizeWave54AiMindText(d.targetName, 'Leader AI');
    const messageText = sanitizeWave54AiMindText(d.message, 'Coordinated colony plans.');
    const intentLabel = formatDialogueIntentLabel(d.intent);
    const speakerBadge = resolveWave54SpeakerBadge({
      actorId: d.speakerId,
      actorRole: d.speakerRole,
      actorName: speakerName,
      kind: 'dialogue',
    });
    const whyDecided = buildWave54CompactWhyDecided({
      message: messageText,
      intentLabel,
    });
    const combined = `${speakerName} ${targetName} ${d.speakerRole ?? ''} ${messageText}`;
    const { primaryCategory, categories } = classifyWave54ClarityCategories({
      speakerBadge,
      kind: 'dialogue',
      text: combined,
    });

    collected.push({
      id: `w54-dialogue-${d.id}`,
      day: Math.max(1, Math.floor(d.day || safeDay)),
      timestamp: formatAiTimestamp(d.day || safeDay, d.hour ?? 12),
      speakerName,
      speakerBadge,
      primaryCategory,
      categories,
      categoryLabel: WAVE54_CATEGORY_LABELS[primaryCategory],
      headline: `${speakerName} to ${targetName}: ${intentLabel}`,
      whyDecided,
      actionSummary: messageText,
      kind: 'dialogue',
      sortOrder: Math.max(1, Math.floor(d.day || safeDay)) * 10000 + Math.round((d.hour ?? 12) * 100) + d.id,
    });
  };

  // 1. Read passed entries (AiMindStreamState or mixed array) or passively fall back to state stream
  if (isStreamObj(entries)) {
    const filtered = filterAiMindStream(entries, {});
    for (const t of filtered.thoughts) pushThought(t);
    for (const d of filtered.dialogues) pushDialogue(d);
  } else if (Array.isArray(entries)) {
    for (let idx = 0; idx < entries.length; idx++) {
      const item = entries[idx];
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      if (typeof rec.decision === 'string' && ('optionsConsidered' in rec || 'situation' in rec)) {
        pushThought({
          id: typeof rec.id === 'number' ? rec.id : idx + 1,
          day: typeof rec.day === 'number' ? rec.day : safeDay,
          hour: typeof rec.hour === 'number' ? rec.hour : 12,
          actorId: typeof rec.actorId === 'string' ? rec.actorId : 'leader_ai',
          actorName: typeof rec.actorName === 'string' ? rec.actorName : 'Leader AI',
          actorRole: (typeof rec.actorRole === 'string' ? rec.actorRole : 'leader_ai') as AiThoughtEntry['actorRole'],
          brainSource: (rec.brainSource === 'llm_live' ? 'llm_live' : 'tactical_brain') as AiBrainSource,
          situation: typeof rec.situation === 'string' ? rec.situation : '',
          optionsConsidered: Array.isArray(rec.optionsConsidered)
            ? (rec.optionsConsidered as AiThoughtEntry['optionsConsidered'])
            : Array.isArray(rec.options)
              ? (rec.options as AiThoughtEntry['optionsConsidered'])
              : [],
          decision: rec.decision,
          actionTaken: typeof rec.actionTaken === 'string' ? rec.actionTaken : rec.decision,
          outcome: typeof rec.outcome === 'string' ? rec.outcome : undefined,
          category: (typeof rec.category === 'string' ? rec.category : 'economy') as AiThoughtCategory,
        });
      } else if (typeof rec.message === 'string' && ('speakerName' in rec || 'speakerId' in rec)) {
        pushDialogue({
          id: typeof rec.id === 'number' ? rec.id : idx + 1,
          day: typeof rec.day === 'number' ? rec.day : safeDay,
          hour: typeof rec.hour === 'number' ? rec.hour : 12,
          speakerId: typeof rec.speakerId === 'string' ? rec.speakerId : `crew_${idx + 1}`,
          speakerName: typeof rec.speakerName === 'string' ? rec.speakerName : 'Colonist',
          speakerRole: typeof rec.speakerRole === 'string' ? rec.speakerRole : 'Specialist',
          targetName: typeof rec.targetName === 'string' ? rec.targetName : 'Leader AI',
          message: rec.message,
          intent: (typeof rec.intent === 'string' ? rec.intent : 'report') as InterAiDialogueIntent,
          linkedDecisionId: typeof rec.linkedDecisionId === 'number' ? rec.linkedDecisionId : undefined,
        });
      } else if (typeof rec.headline === 'string') {
        const speakerName = sanitizeWave54AiMindText(rec.actorName ?? rec.speakerName ?? '', 'Colony Steward');
        const headline = sanitizeWave54AiMindText(rec.headline, 'Colony decision');
        const detail = sanitizeWave54AiMindText(rec.detail ?? rec.summary ?? '', '');
        const dayVal = typeof rec.day === 'number' && Number.isFinite(rec.day) ? Math.max(1, Math.floor(rec.day)) : safeDay;
        const speakerBadge = resolveWave54SpeakerBadge({
          actorId: typeof rec.actorId === 'string' ? rec.actorId : undefined,
          actorRole: typeof rec.kindLabel === 'string' ? rec.kindLabel : undefined,
          actorName: speakerName,
          kind: rec.kind === 'debate' ? 'dialogue' : 'decision',
        });
        const whyDecided = buildWave54CompactWhyDecided({
          situation: detail,
          decision: headline,
        });
        const { primaryCategory, categories } = classifyWave54ClarityCategories({
          speakerBadge,
          kind: rec.kind === 'debate' ? 'dialogue' : 'decision',
          rawCategory: typeof rec.category === 'string' ? rec.category : undefined,
          text: `${headline} ${detail} ${speakerName}`,
        });
        collected.push({
          id: typeof rec.id === 'string' ? `w54-ext-${rec.id}` : `w54-ext-${idx + 1}`,
          day: dayVal,
          timestamp: typeof rec.timestamp === 'string' ? sanitizeWave54AiMindText(rec.timestamp) : `Day ${dayVal}`,
          speakerName,
          speakerBadge,
          primaryCategory,
          categories,
          categoryLabel: WAVE54_CATEGORY_LABELS[primaryCategory],
          headline,
          whyDecided,
          actionSummary: detail || headline,
          kind: rec.kind === 'debate' ? 'dialogue' : 'decision',
          sortOrder: dayVal * 10000 + seq++,
        });
      }
    }
  } else {
    const stateStream =
      s?.livingExpansion?.aiMindStream ??
      s?.livingExpansion?.aiThoughtStream ??
      s?.aiMindStream ??
      s?.aiThoughtStream ??
      null;
    if (isStreamObj(stateStream)) {
      const filtered = filterAiMindStream(stateStream, {});
      for (const t of filtered.thoughts) pushThought(t);
      for (const d of filtered.dialogues) pushDialogue(d);
    }
  }

  // 2. Passively synthesize grounded Wave 48-53 living-world context from state.livingExpansion (zero mutation)
  const geo = decodeWave54RivalGeopoliticsPassive(s?.livingExpansion?.rivalGeopolitics);
  if (geo) {
    for (const ult of (geo.activeUltimatums ?? []).slice(0, 2)) {
      const empire = sanitizeWave54AiMindText(ult.empireName, 'Rival Empire');
      const daysLeft = Math.max(0, Math.floor((ult.deadlineDay ?? safeDay) - safeDay));
      const countdown = daysLeft === 0 ? 'due today' : `${daysLeft}d remaining`;
      const headline = `Crusade Ultimatum from ${empire} (${countdown})`;
      const whyDecided = buildWave54CompactWhyDecided({
        situation: `${empire} issued an ideological ultimatum — Peace Summit, tribute, or full defense required by Day ${ult.deadlineDay}.`,
      });
      collected.push({
        id: `w54-geo-ult-${ult.id ?? seq}`,
        day: Math.max(1, Math.floor(ult.issuedDay || safeDay)),
        timestamp: `Day ${Math.max(1, Math.floor(ult.issuedDay || safeDay))}`,
        speakerName: 'Diplomatic Council',
        speakerBadge: 'Diplomatic Envoy',
        primaryCategory: 'geopolitics',
        categories: ['geopolitics'],
        categoryLabel: 'Geopolitics',
        headline,
        whyDecided,
        actionSummary: sanitizeWave54AiMindText(ult.reason, 'Preparing diplomatic response or bastion defenses.'),
        kind: 'world_event',
        sortOrder: safeDay * 10000 + 880 + seq++,
      });
    }
    for (const entry of (geo.aiMindLog ?? []).slice(-2)) {
      const cleanText = sanitizeWave54AiMindText(entry.text);
      if (!cleanText) continue;
      collected.push({
        id: `w54-geo-mind-${entry.day}-${seq}`,
        day: Math.max(1, Math.floor(entry.day || safeDay)),
        timestamp: `Day ${Math.max(1, Math.floor(entry.day || safeDay))}`,
        speakerName: 'Diplomatic Council',
        speakerBadge: 'Diplomatic Envoy',
        primaryCategory: 'geopolitics',
        categories: ['geopolitics'],
        categoryLabel: 'Geopolitics',
        headline: cleanText,
        whyDecided: buildWave54CompactWhyDecided({
          situation: cleanText,
        }),
        actionSummary: cleanText,
        kind: 'world_event',
        sortOrder: Math.max(1, Math.floor(entry.day || safeDay)) * 10000 + 700 + seq++,
      });
    }
  }

  const town = decodeWave54TownMemoirsPassive(s?.livingExpansion?.townMemoirs);
  if (town?.activeFestival) {
    const fest = town.activeFestival;
    const festName = sanitizeWave54AiMindText(fest.name || fest.id, 'Town Festival');
    const moraleBoost = Math.max(0, Math.round(fest.moraleBoost ?? 0));
    const headline = `${festName} underway (+${moraleBoost} Mood)`;
    const whyDecided = buildWave54CompactWhyDecided({
      situation: sanitizeWave54AiMindText(
        fest.spectacleBanner || `${fest.attendeeCount ?? 0} colonists gathered to celebrate ${festName} and lift settlement unity.`
      ),
    });
    collected.push({
      id: `w54-town-fest-${fest.id}-${fest.startedDay ?? safeDay}`,
      day: Math.max(1, Math.floor(fest.startedDay || safeDay)),
      timestamp: `Day ${Math.max(1, Math.floor(fest.startedDay || safeDay))}`,
      speakerName: 'Town Hearth Council',
      speakerBadge: 'Colony Steward',
      primaryCategory: 'festivals_kids',
      categories: ['festivals_kids'],
      categoryLabel: 'Festivals & Kids',
      headline,
      whyDecided,
      actionSummary: `${festName} celebration boosts morale and neighborhood bonds.`,
      kind: 'world_event',
      sortOrder: safeDay * 10000 + 820 + seq++,
    });
  }

  const offworld = decodeWave54OffworldPassive(s?.livingExpansion?.offworld ?? s?.wave50Offworld);
  if (offworld) {
    for (const col of (offworld.daughterColonies ?? []).slice(0, 3)) {
      if (col.status === 'under_raid' || col.activeRaid) {
        const colName = sanitizeWave54AiMindText(col.name, 'Daughter Colony');
        const raider = sanitizeWave54AiMindText(col.activeRaid?.raiderFaction, 'Frontier Raiders');
        const headline = `Daughter Colony Distress · ${colName} under raid`;
        const whyDecided = buildWave54CompactWhyDecided({
          situation: `${raider} assaulted ${colName} — relief supplies needed by Day ${col.activeRaid?.deadlineDay ?? safeDay} to hold tribute lanes.`,
        });
        collected.push({
          id: `w54-daughter-raid-${col.id}`,
          day: Math.max(1, Math.floor(col.activeRaid?.startedDay || safeDay)),
          timestamp: `Day ${Math.max(1, Math.floor(col.activeRaid?.startedDay || safeDay))}`,
          speakerName: colName,
          speakerBadge: 'Diplomatic Envoy',
          primaryCategory: 'geopolitics',
          categories: ['geopolitics'],
          categoryLabel: 'Geopolitics',
          headline,
          whyDecided,
          actionSummary: `Reinforce ${colName} garrison to defend regional frontier output.`,
          kind: 'world_event',
          sortOrder: safeDay * 10000 + 860 + seq++,
        });
      }
    }
  }

  const activeExo = s?.livingExpansion?.activeExoplanet as Record<string, unknown> | null | undefined;
  if (activeExo && typeof activeExo === 'object' && !Array.isArray(activeExo)) {
    const worldNum = typeof activeExo.worldNumber === 'number' && Number.isFinite(activeExo.worldNumber)
      ? Math.floor(activeExo.worldNumber)
      : 0;
    if (worldNum >= 2) {
      const planetName = sanitizeWave54AiMindText(
        typeof activeExo.name === 'string' && activeExo.name.trim()
          ? activeExo.name
          : typeof activeExo.id === 'string'
            ? activeExo.id
            : 'Exoplanet Frontier',
        'Exoplanet Frontier'
      );
      const headline = `World #${worldNum} Arrival · ${planetName}`;
      const whyDecided = buildWave54CompactWhyDecided({
        situation: `Colony landed on ${planetName} with carried archives and blueprints to build a new interstellar dynasty.`,
      });
      collected.push({
        id: `w54-exo-world-${worldNum}`,
        day: safeDay,
        timestamp: `Day ${safeDay}`,
        speakerName: 'Expedition Command',
        speakerBadge: 'Colony Steward',
        primaryCategory: 'alien_tech',
        categories: ['alien_tech'],
        categoryLabel: 'Alien & Tech',
        headline,
        whyDecided,
        actionSummary: `Active planetary modifiers engaged on ${planetName}.`,
        kind: 'world_event',
        sortOrder: safeDay * 10000 + 810 + seq++,
      });
    }
  }

  const alien = decodeWave54AlienAscensionPassive(
    s?.livingExpansion?.alienAscension ?? s?.wave46AlienAscension
  );
  if (
    alien &&
    ((alien.unlockedTechs?.length ?? 0) > 0 ||
      (alien.androids?.length ?? 0) > 0 ||
      (alien.totalRaidsDiscovered ?? 0) > 0)
  ) {
    const bpCount = alien.unlockedTechs?.length ?? 0;
    const androidCount = alien.androids?.length ?? 0;
    const headline =
      androidCount > 0
        ? `Alien Ascension Active · ${bpCount} Xeno Blueprints & ${androidCount} Ascended`
        : `Xeno-Tech Research Active · ${bpCount} Decoded Blueprint${bpCount === 1 ? '' : 's'}`;
    const whyDecided = buildWave54CompactWhyDecided({
      situation: `Salvaged alien relics power Xeno-Forge production and late-game civilization ascension.`,
    });
    collected.push({
      id: `w54-alien-ascension-${bpCount}-${androidCount}`,
      day: safeDay,
      timestamp: `Day ${safeDay}`,
      speakerName: 'Xeno-Decoding Lab',
      speakerBadge: 'Colony Steward',
      primaryCategory: 'alien_tech',
      categories: ['alien_tech'],
      categoryLabel: 'Alien & Tech',
      headline,
      whyDecided,
      actionSummary: `Advancing alien tech blueprints and colony marvels.`,
      kind: 'world_event',
      sortOrder: safeDay * 10000 + 790 + seq++,
    });
  }

  // Deduplicate cleanly by normalized headline + speakerBadge (newest wins)
  const dedupedMap = new Map<string, Wave54AiMindClarityEntryView>();
  for (const item of collected) {
    const dedupKey = `${item.speakerBadge}::${item.headline.toLowerCase()}`;
    const existing = dedupedMap.get(dedupKey);
    if (!existing || item.sortOrder > existing.sortOrder) {
      dedupedMap.set(dedupKey, item);
    }
  }

  const allEntries = Array.from(dedupedMap.values()).sort(
    (a, b) => b.sortOrder - a.sortOrder || a.id.localeCompare(b.id)
  );

  const counts = {
    all: allEntries.length,
    leader: allEntries.filter((e) => e.categories.includes('leader')).length,
    crew: allEntries.filter((e) => e.categories.includes('crew')).length,
    geopolitics: allEntries.filter((e) => e.categories.includes('geopolitics')).length,
    festivals_kids: allEntries.filter((e) => e.categories.includes('festivals_kids')).length,
    alien_tech: allEntries.filter((e) => e.categories.includes('alien_tech')).length,
  };

  const categoryChips: Wave54ClarityCategoryChip[] = [
    { id: 'all', label: 'All', count: counts.all },
    { id: 'leader', label: 'Leader', count: counts.leader },
    { id: 'crew', label: 'Crew', count: counts.crew },
    { id: 'geopolitics', label: 'Geopolitics', count: counts.geopolitics },
    { id: 'festivals_kids', label: 'Festivals & Kids', count: counts.festivals_kids },
    { id: 'alien_tech', label: 'Alien & Tech', count: counts.alien_tech },
  ];

  const speakerBadgeCounts: Record<Wave54SpeakerBadge, number> = {
    'Leader AI': 0,
    'Crew Dialogue': 0,
    'Colony Steward': 0,
    'Diplomatic Envoy': 0,
  };
  for (const item of allEntries) {
    speakerBadgeCounts[item.speakerBadge] += 1;
  }

  const visibleEntries =
    category === 'all'
      ? allEntries
      : allEntries.filter((entry) => entry.categories.includes(category));

  const emptyStateMessage =
    category === 'geopolitics'
      ? 'No geopolitical summits, rival ultimatums, or daughter colony alerts logged yet.'
      : category === 'festivals_kids'
        ? 'No town festivals, weddings, or schoolhouse milestones logged yet.'
        : category === 'alien_tech'
          ? 'No Xeno-Forge, alien ascension, exoplanet, or R&D decisions logged yet.'
          : category === 'leader'
            ? 'No Leader AI directives logged yet. Decisions will appear here with plain-English rationale.'
            : category === 'crew'
              ? 'No Crew Dialogue exchanges logged yet. Colonist discussions will appear here as events unfold.'
              : 'No living-world AI decisions logged yet. As the colony grows, every Leader, Crew, Geopolitics, Festival, and Alien Tech decision appears here in plain English.';

  return {
    activeCategory: category,
    categoryChips,
    counts,
    entries: allEntries,
    visibleEntries,
    speakerBadgeCounts,
    hasAnyData: allEntries.length > 0,
    emptyStateMessage,
  };
}

export function AiMindFeedPanel({
  stream,
  state = null,
  initialTab = 'leader_mind',
  initialInnovCategory = 'all',
  initialClarityCategory = 'all',
  onClose,
  onSelectActor,
  className = '',
}: AiMindFeedPanelProps): React.ReactElement {
  const [activeTab, setActiveTab] = useState<AiMindFeedTab>(() => normalizeTab(initialTab));
  const [innovCategory, setInnovCategory] = useState<Wave44AiMindInnovCategory>(() =>
    normalizeWave44Category(initialInnovCategory)
  );
  const [clarityCategory, setClarityCategory] = useState<Wave54AiMindClarityCategory>(() =>
    normalizeWave54ClarityCategory(initialClarityCategory)
  );
  const [clarityExpanded, setClarityExpanded] = useState<boolean>(false);
  const [actorFilter, setActorFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [pausedFeed, setPausedFeed] = useState<boolean>(false);
  const [frozenStream, setFrozenStream] = useState<AiMindStreamState | null>(null);
  const [copiedNotice, setCopiedNotice] = useState<boolean>(false);

  const liveNextId = stream?.nextId ?? 1;
  const activeStream = pausedFeed && frozenStream ? frozenStream : stream;
  const heldUpdatesCount =
    pausedFeed && frozenStream ? Math.max(0, liveNextId - frozenStream.nextId) : 0;

  useEffect(() => {
    if (!copiedNotice) return;
    const timer = setTimeout(() => setCopiedNotice(false), 2000);
    return () => clearTimeout(timer);
  }, [copiedNotice]);

  const handleTogglePause = () => {
    if (pausedFeed) {
      setPausedFeed(false);
      setFrozenStream(null);
    } else {
      const snapshot: AiMindStreamState = stream
        ? {
            thoughts: stream.thoughts.slice(),
            dialogues: stream.dialogues.slice(),
            nextId: stream.nextId,
          }
        : { thoughts: [], dialogues: [], nextId: 1 };
      setFrozenStream(snapshot);
      setPausedFeed(true);
    }
  };

  const vm = useMemo(
    () =>
      buildAiMindFeedViewModel(activeStream, activeTab, {
        actorId: actorFilter,
        category: categoryFilter,
        searchQuery,
      }),
    [activeStream, activeTab, actorFilter, categoryFilter, searchQuery]
  );

  const innovVm = useMemo(
    () => buildWave44AiMindInnovViewModel(state, innovCategory, activeStream),
    [state, innovCategory, activeStream]
  );

  const clarityVm = useMemo(
    () => buildWave54AiMindClaritySummary(state, activeStream, clarityCategory),
    [state, activeStream, clarityCategory]
  );

  const hasActiveFilter =
    actorFilter !== 'all' || categoryFilter !== 'all' || searchQuery.trim().length > 0;

  const handleCopyDigest = async () => {
    if (!vm.summary.hasAnyData) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(vm.digestText);
      }
      setCopiedNotice(true);
    } catch {
      setCopiedNotice(false);
    }
  };

  const handleClearFilters = () => {
    setActorFilter('all');
    setCategoryFilter('all');
    setSearchQuery('');
  };

  return (
    <section
      data-testid="ai-mind-feed-panel"
      aria-label="Live AI Mind and Inter-AI Council Dialogue"
      className={`w-full max-w-full overflow-x-hidden rounded-2xl bg-slate-950/95 border border-slate-700/70 text-slate-100 shadow-2xl flex flex-col ${className}`}
    >
      {/* Header */}
      <header className="px-3 py-2.5 bg-slate-900/95 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 min-w-0">
        <div className="min-w-0 flex-1 flex items-center gap-2">
          <div className="h-9 w-9 rounded-xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center shrink-0">
            <Brain size={18} className="text-emerald-300" aria-hidden />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-bold text-slate-100 leading-tight break-words min-w-0">
              AI Mind &amp; Council Dialogue
            </h2>
            <p className="text-xs text-slate-300 leading-snug break-words min-w-0">
              {vm.summary.totalThoughts} decisions · {vm.summary.totalDialogues} messages
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 ml-auto">
          <button
            type="button"
            data-testid="ai-mind-copy-digest-btn"
            onClick={handleCopyDigest}
            disabled={!vm.summary.hasAnyData}
            aria-label="Copy plain-English AI digest"
            className="min-h-[44px] px-2.5 rounded-xl border border-slate-700 bg-slate-900 text-xs font-semibold text-slate-100 hover:bg-slate-800 disabled:bg-slate-900/60 disabled:border-slate-800 disabled:text-slate-400 disabled:cursor-not-allowed inline-flex items-center gap-1.5 transition"
          >
            <Copy size={14} aria-hidden />
            <span>{copiedNotice ? 'Copied' : 'Digest'}</span>
          </button>

          {onClose && (
            <button
              type="button"
              data-testid="ai-mind-close-btn"
              onClick={onClose}
              aria-label="Close AI Mind panel"
              className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-700 bg-slate-900 text-slate-100 hover:bg-slate-800 flex items-center justify-center transition"
            >
              <X size={18} aria-hidden />
            </button>
          )}
        </div>
      </header>

      {/* Primary 3-Tab Switcher (390px zero-truncation grid) */}
      <nav
        aria-label="AI Mind views"
        className="px-2.5 py-2 bg-slate-900/80 border-b border-slate-800 grid grid-cols-3 gap-1.5 min-w-0"
      >
        {vm.tabs.map((tab) => {
          const isActive = vm.activeTab === tab.id;
          const testId =
            tab.id === 'leader_mind'
              ? 'ai-mind-tab-leader'
              : tab.id === 'ai_chat'
                ? 'ai-mind-tab-chat'
                : 'ai-mind-tab-actions';
          return (
            <button
              key={tab.id}
              type="button"
              data-testid={testId}
              aria-pressed={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[44px] min-w-0 px-1.5 sm:px-2 py-1.5 rounded-xl border text-[11px] sm:text-xs font-bold leading-tight text-center flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 transition ${
                isActive
                  ? 'bg-emerald-500/20 border-emerald-400/65 text-emerald-100 shadow-sm'
                  : 'bg-slate-900 border-slate-700/80 text-slate-300 hover:text-slate-100 hover:border-slate-600'
              }`}
            >
              <span className="leading-tight break-words min-w-0">{tab.label}</span>
              <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-slate-950/70 text-[10px] leading-none tabular-nums text-slate-200">
                {tab.count}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Pause Feed to Read Control + Search Bar */}
      <div className="px-2.5 py-2 bg-slate-950/90 border-b border-slate-800/90 space-y-2 min-w-0">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <button
            type="button"
            data-testid="ai-mind-pause-toggle"
            aria-pressed={pausedFeed}
            onClick={handleTogglePause}
            className={`min-h-[44px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition shrink-0 ${
              pausedFeed
                ? 'bg-amber-500/20 border-amber-400/60 text-amber-100'
                : 'bg-slate-900 border-slate-700 text-slate-100 hover:border-slate-500'
            }`}
          >
            {pausedFeed ? <Play size={14} aria-hidden /> : <Pause size={14} aria-hidden />}
            <span>{pausedFeed ? 'Resume Live Feed' : 'Pause Feed to Read'}</span>
          </button>

          <label className="relative flex-1 min-w-[140px]">
            <span className="sr-only">Search AI thoughts and dialogues</span>
            <Search
              size={14}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
              aria-hidden
            />
            <input
              type="search"
              data-testid="ai-mind-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search thoughts, options, names..."
              className="w-full min-h-[44px] pl-8 pr-2.5 rounded-xl bg-slate-900 border border-slate-700/80 text-xs text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-emerald-400"
            />
          </label>
        </div>

        {pausedFeed && (
          <div
            data-testid="ai-mind-paused-banner"
            role="status"
            className="rounded-xl bg-amber-500/10 border border-amber-400/40 px-2.5 py-1.5 text-xs text-amber-100 flex items-center justify-between gap-2 min-w-0"
          >
            <span className="min-w-0 break-words">
              Feed paused for reading
              {heldUpdatesCount > 0
                ? ` · ${heldUpdatesCount} new ${heldUpdatesCount === 1 ? 'update' : 'updates'} held`
                : ' · live scroll locked'}
            </span>
          </div>
        )}

        {/* Contextual Filter Strip: Categories on Leader Mind, Colonist Chips on Sim Actions */}
        {vm.activeTab === 'leader_mind' && vm.categoryChips.length > 1 && (
          <div
            data-testid="ai-mind-category-filters"
            className="flex items-center gap-1.5 overflow-x-auto pb-0.5 min-w-0"
          >
            {vm.categoryChips.map((chip) => {
              const selected = categoryFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  data-testid={`ai-mind-category-chip-${chip.id}`}
                  aria-pressed={selected}
                  onClick={() => setCategoryFilter(chip.id)}
                  className={`min-h-[44px] shrink-0 px-2.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1 transition ${
                    selected
                      ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-100'
                      : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-slate-100'
                  }`}
                >
                  <span>{chip.label}</span>
                  <span className="text-[10px] tabular-nums text-slate-300">{chip.count}</span>
                </button>
              );
            })}
          </div>
        )}

        {vm.activeTab === 'sim_actions' && (
          <div
            data-testid="ai-mind-actor-filters"
            className="flex items-center gap-1.5 overflow-x-auto pb-0.5 min-w-0"
          >
            {vm.actorChips.map((chip) => {
              const selected = actorFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  data-testid={`ai-mind-actor-chip-${chip.id}`}
                  aria-pressed={selected}
                  onClick={() => {
                    setActorFilter(chip.id);
                    if (chip.id !== 'all' && onSelectActor) {
                      onSelectActor(chip.id);
                    }
                  }}
                  className={`min-h-[44px] shrink-0 px-2.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                    selected
                      ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-100'
                      : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-slate-100'
                  }`}
                >
                  <Users size={12} aria-hidden />
                  <span>{chip.label}</span>
                  <span className="text-[10px] tabular-nums text-slate-300">{chip.count}</span>
                </button>
              );
            })}
          </div>
        )}

        {hasActiveFilter && (
          <div className="flex items-center justify-end">
            <button
              type="button"
              data-testid="ai-mind-clear-filters-btn"
              onClick={handleClearFilters}
              disabled={!hasActiveFilter}
              className="min-h-[44px] px-3 rounded-xl border border-slate-700 bg-slate-900 text-xs font-semibold text-slate-200 hover:text-slate-100 disabled:text-slate-400 transition"
            >
              Reset Filters
            </button>
          </div>
        )}
      </div>

      {/* Wave 44: Live AI Mind Innovation & Dynasty Debate Stream */}
      <div
        data-testid="wave44-aimind-innov-strip"
        className="px-2.5 py-2 bg-slate-900/80 border-b border-slate-800 space-y-2 min-w-0"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <Sparkles size={13} className="text-indigo-300 shrink-0" aria-hidden />
              <h3 className="text-xs font-bold text-slate-100 leading-snug break-words min-w-0">
                Innovation &amp; Dynasty Stream
              </h3>
            </div>
            <p className="text-[11px] text-slate-300 leading-snug break-words">
              {innovVm.summary.activeOrProposedCount} Active R&amp;D ·{' '}
              {innovVm.summary.weddingCount} Weddings · {innovVm.summary.graduationCount}{' '}
              Graduations
            </p>
          </div>

          <div
            data-testid="wave44-innov-category-chips"
            className="flex flex-wrap items-center gap-1.5 min-w-0"
          >
            {innovVm.categoryChips.map((chip) => {
              const selected = innovVm.activeCategory === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  data-testid={`wave44-innov-filter-${chip.id}`}
                  aria-pressed={selected}
                  disabled={false}
                  onClick={() => setInnovCategory(chip.id)}
                  className={`min-h-[44px] shrink-0 px-2.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1 transition disabled:text-slate-400 ${
                    selected
                      ? 'bg-indigo-500/20 border-indigo-400/65 text-indigo-100'
                      : 'bg-slate-950 border-slate-700 text-slate-300 hover:text-slate-100 hover:border-slate-500'
                  }`}
                >
                  <span>{chip.label}</span>
                  <span className="text-[10px] tabular-nums text-slate-300">{chip.count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {(innovVm.activeCategory === 'all' || innovVm.activeCategory === 'innovations') &&
          innovVm.activeOrProposedInnovations.length > 0 && (
            <div
              data-testid="wave44-innov-cards"
              className="flex flex-col sm:flex-row gap-2 min-w-0"
            >
              {innovVm.activeOrProposedInnovations.slice(0, 3).map((item) => (
                <div
                  key={item.id}
                  data-testid="wave44-innov-card"
                  className="flex-1 min-w-0 rounded-xl bg-slate-950/85 border border-indigo-500/35 p-2.5 space-y-1.5 [overflow-wrap:anywhere]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1 min-w-0">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-500/15 border border-indigo-400/45 text-[10px] font-bold text-indigo-200">
                      <BookOpen size={10} aria-hidden />
                      <span>{item.domain}</span>
                    </span>
                    <span className="text-[11px] font-bold tabular-nums text-emerald-200 shrink-0">
                      {item.progressPct}% R&amp;D
                    </span>
                  </div>
                  <div className="text-xs font-bold text-slate-100 leading-snug break-words">
                    {item.title}
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-indigo-400"
                      style={{ width: `${Math.max(6, item.progressPct)}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-slate-300 leading-snug break-words">
                    {item.statusLabel} · {item.summary}
                  </p>
                </div>
              ))}
            </div>
          )}

        {innovVm.visibleEntries.length === 0 ? (
          <div
            data-testid="wave44-innov-empty"
            className="rounded-xl bg-slate-950/70 border border-slate-800 px-2.5 py-2 text-[11px] text-slate-300 leading-snug break-words"
          >
            {innovVm.emptyStateMessage}
          </div>
        ) : (
          <div data-testid="wave44-innov-stream-list" className="space-y-1.5 min-w-0">
            {innovVm.visibleEntries.slice(0, 4).map((entry) => (
              <div
                key={entry.id}
                data-testid="wave44-innov-stream-entry"
                className="rounded-xl bg-slate-950/80 border border-slate-800 px-2.5 py-2 space-y-0.5 min-w-0 [overflow-wrap:anywhere]"
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-[10px] font-bold text-slate-200">
                      {entry.category === 'dynasty' ? (
                        <Award size={10} className="text-amber-300" aria-hidden />
                      ) : entry.category === 'innovations' ? (
                        <Sparkles size={10} className="text-indigo-300" aria-hidden />
                      ) : (
                        <MessageSquare size={10} className="text-emerald-300" aria-hidden />
                      )}
                      <span>{entry.categoryLabel}</span>
                    </span>
                    <span className="text-[10px] font-semibold text-slate-300">
                      {entry.kindLabel}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-300 tabular-nums shrink-0">
                    {entry.timestamp}
                  </span>
                </div>
                <div className="text-xs font-semibold text-slate-100 leading-snug break-words">
                  {entry.headline}
                </div>
                <p className="text-[11px] text-slate-300 leading-snug break-words">
                  {entry.detail}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Wave 54: Living-World AI Mind Clarity Strip (Mobile 390x844 Optimized) */}
      <div
        data-testid="wave54-aimind-clarity-strip"
        className="px-2.5 py-2 bg-slate-950/90 border-b border-slate-800 space-y-2 min-w-0"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <Globe size={13} className="text-emerald-300 shrink-0" aria-hidden />
              <h3 className="text-xs font-bold text-slate-100 leading-snug break-words min-w-0">
                Living-World AI Clarity Stream
              </h3>
            </div>
            <p className="text-[11px] text-slate-300 leading-snug break-words">
              {clarityVm.counts.leader} Leader · {clarityVm.counts.crew} Crew ·{' '}
              {clarityVm.counts.geopolitics} Geopolitics · {clarityVm.counts.festivals_kids}{' '}
              Festivals &amp; Kids · {clarityVm.counts.alien_tech} Alien &amp; Tech
            </p>
          </div>

          <button
            type="button"
            data-testid="wave54-clarity-scroll-toggle"
            disabled={clarityVm.visibleEntries.length <= 4}
            onClick={() => setClarityExpanded((prev) => !prev)}
            className="min-h-[44px] shrink-0 px-3 rounded-xl border border-slate-700 bg-slate-900 text-xs font-semibold text-slate-100 hover:border-slate-500 disabled:bg-slate-900/60 disabled:border-slate-800 disabled:text-slate-400 disabled:cursor-not-allowed transition"
          >
            {clarityExpanded ? 'Compact View' : `Show All (${clarityVm.visibleEntries.length})`}
          </button>
        </div>

        <div
          data-testid="wave54-clarity-category-chips"
          className="flex items-center gap-1.5 overflow-x-auto pb-0.5 min-w-0"
        >
          {clarityVm.categoryChips.map((chip) => {
            const selected = clarityVm.activeCategory === chip.id;
            const slug = chip.id.replace(/_/g, '-');
            return (
              <button
                key={chip.id}
                type="button"
                data-testid={`wave54-clarity-filter-${slug}`}
                aria-pressed={selected}
                disabled={false}
                onClick={() => setClarityCategory(chip.id)}
                className={`min-h-[44px] shrink-0 whitespace-nowrap px-2.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1 transition disabled:text-slate-400 ${
                  selected
                    ? 'bg-emerald-500/20 border-emerald-400/65 text-emerald-100'
                    : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-slate-100 hover:border-slate-500'
                }`}
              >
                <span>{chip.label}</span>
                <span className="text-[10px] tabular-nums text-slate-300">{chip.count}</span>
              </button>
            );
          })}
        </div>

        {clarityVm.visibleEntries.length === 0 ? (
          <div
            data-testid="wave54-clarity-empty"
            className="rounded-xl bg-slate-900/75 border border-slate-800 px-2.5 py-2 text-[11px] text-slate-300 leading-snug break-words"
          >
            {clarityVm.emptyStateMessage}
          </div>
        ) : (
          <div data-testid="wave54-clarity-list" className="space-y-1.5 min-w-0">
            {clarityVm.visibleEntries.slice(0, clarityExpanded ? 12 : 4).map((entry) => (
              <article
                key={entry.id}
                data-testid="wave54-clarity-card"
                className="rounded-xl bg-slate-900/90 border border-slate-700/80 p-2.5 space-y-1.5 min-w-0 [overflow-wrap:anywhere]"
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span
                      data-testid="wave54-speaker-badge"
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${speakerBadgeClasses(
                        entry.speakerBadge
                      )}`}
                    >
                      {entry.speakerBadge === 'Diplomatic Envoy' ? (
                        <Shield size={10} aria-hidden />
                      ) : entry.primaryCategory === 'alien_tech' ? (
                        <Rocket size={10} aria-hidden />
                      ) : (
                        <Brain size={10} aria-hidden />
                      )}
                      <span>{entry.speakerBadge}</span>
                    </span>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-950 border border-slate-700 text-[10px] font-semibold text-slate-200">
                      {entry.categoryLabel}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-200 truncate min-w-0">
                      {entry.speakerName}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-300 tabular-nums shrink-0">
                    {entry.timestamp}
                  </span>
                </div>

                <div className="text-xs font-bold text-slate-100 leading-snug min-w-0 break-words">
                  {entry.headline}
                </div>

                <div
                  data-testid="wave54-why-decided"
                  className="flex flex-col sm:flex-row sm:items-baseline gap-1 rounded-lg bg-slate-950/85 border border-slate-800 px-2 py-1.5 min-w-0"
                >
                  <span className="shrink-0 text-[10px] font-bold uppercase tracking-wide text-emerald-300">
                    Why They Decided This
                  </span>
                  <span className="text-[11px] text-slate-200 leading-snug min-w-0 break-words">
                    {entry.whyDecided}
                  </span>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Main Content Feed */}
      <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2.5 min-w-0">
        {/* TAB 1: LEADER MIND */}
        {vm.activeTab === 'leader_mind' &&
          (vm.decisionCards.length === 0 ? (
            <div
              data-testid="ai-mind-empty-state"
              className="rounded-xl bg-slate-900/80 border border-slate-800 p-4 text-center text-xs text-slate-300 leading-relaxed"
            >
              {vm.emptyStateMessage}
            </div>
          ) : (
            vm.decisionCards.map((card) => (
              <article
                key={card.id}
                data-testid="ai-mind-decision-card"
                className="rounded-xl bg-slate-900/90 border border-slate-700/75 p-3 space-y-2.5 min-w-0 [overflow-wrap:anywhere]"
              >
                {/* Card Meta Row */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    {card.speakerBadge && (
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-bold ${speakerBadgeClasses(
                          card.speakerBadge
                        )}`}
                      >
                        {card.speakerBadge}
                      </span>
                    )}

                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-bold ${
                        card.brainSource === 'llm_live'
                          ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                          : 'bg-amber-500/15 border-amber-400/50 text-amber-200'
                      }`}
                    >
                      {card.brainSource === 'llm_live' ? (
                        <Sparkles size={11} aria-hidden />
                      ) : (
                        <Cpu size={11} aria-hidden />
                      )}
                      <span>{card.brainSourceBadge}</span>
                    </span>

                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-semibold ${categoryBadgeClasses(
                        card.category
                      )}`}
                    >
                      {card.categoryLabel}
                    </span>

                    <span className="text-xs font-semibold text-slate-200 truncate">
                      {card.actorName}
                    </span>
                  </div>

                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-300 tabular-nums shrink-0">
                    <Clock size={11} aria-hidden />
                    <span>{card.timestamp}</span>
                  </span>
                </div>

                {/* Why / Situation */}
                <div className="rounded-lg bg-slate-950/75 border border-slate-800 px-2.5 py-2 space-y-0.5 min-w-0">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-slate-300">
                    Why They Decided This
                  </div>
                  <p className="text-xs text-slate-100 leading-relaxed break-words">
                    {card.situation}
                  </p>
                </div>

                {/* Options Considered Visual Score Bars */}
                {card.options.length > 0 && (
                  <div data-testid="ai-mind-options-list" className="space-y-1.5">
                    <div className="text-[11px] font-bold uppercase tracking-wide text-slate-300">
                      Options Considered
                    </div>
                    <div className="space-y-1.5">
                      {card.options.map((opt, idx) => (
                        <div
                          key={`${card.id}-opt-${idx}`}
                          className={`rounded-lg border px-2.5 py-2 space-y-1 min-w-0 ${
                            opt.chosen
                              ? 'bg-emerald-500/15 border-emerald-400/55'
                              : 'bg-slate-950/60 border-slate-800'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2 min-w-0">
                            <span
                              className={`text-xs font-semibold leading-snug break-words min-w-0 ${
                                opt.chosen ? 'text-emerald-100' : 'text-slate-200'
                              }`}
                            >
                              {opt.label}
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {opt.chosen && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-500/25 text-emerald-200 text-[10px] font-bold uppercase">
                                  <CheckCircle2 size={10} aria-hidden />
                                  Chosen
                                </span>
                              )}
                              <span
                                className={`text-xs font-bold tabular-nums ${
                                  opt.chosen ? 'text-emerald-200' : 'text-slate-300'
                                }`}
                              >
                                {opt.score}
                              </span>
                            </div>
                          </div>

                          <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                opt.chosen ? 'bg-emerald-400' : 'bg-slate-500'
                              }`}
                              style={{ width: `${opt.barWidthPct}%` }}
                            />
                          </div>

                          {!opt.chosen && opt.rejectedReason && (
                            <p className="text-[11px] text-slate-300 leading-snug break-words">
                              Skipped: {opt.rejectedReason}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Decision Executed & Result */}
                <div className="grid grid-cols-1 gap-1.5 pt-0.5">
                  <div className="rounded-lg bg-slate-950/75 border border-emerald-500/30 px-2.5 py-2 space-y-0.5">
                    <div className="text-[11px] font-bold uppercase tracking-wide text-emerald-300">
                      Decision Executed
                    </div>
                    <p className="text-xs font-semibold text-slate-100 leading-snug break-words">
                      {card.decision}
                    </p>
                    <p className="text-xs text-slate-300 leading-snug break-words">
                      {card.actionTaken}
                    </p>
                  </div>

                  <div className="rounded-lg bg-slate-950/60 border border-slate-800 px-2.5 py-2 space-y-0.5">
                    <div className="text-[11px] font-bold uppercase tracking-wide text-slate-300">
                      Result
                    </div>
                    <p className="text-xs text-slate-100 leading-snug break-words">
                      {card.outcome}
                    </p>
                  </div>
                </div>
              </article>
            ))
          ))}

        {/* TAB 2: AI CHAT */}
        {vm.activeTab === 'ai_chat' &&
          (vm.dialogueBubbles.length === 0 ? (
            <div
              data-testid="ai-mind-empty-state"
              className="rounded-xl bg-slate-900/80 border border-slate-800 p-4 text-center text-xs text-slate-300 leading-relaxed"
            >
              {vm.emptyStateMessage}
            </div>
          ) : (
            vm.dialogueBubbles.map((bubble) => (
              <article
                key={bubble.id}
                data-testid="ai-mind-dialogue-bubble"
                className={`rounded-2xl border p-3 space-y-1.5 min-w-0 [overflow-wrap:anywhere] ${
                  bubble.isLeaderSpeaker
                    ? 'bg-emerald-950/35 border-emerald-500/40'
                    : 'bg-slate-900/90 border-slate-700/75'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    {bubble.speakerBadge && (
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-bold ${speakerBadgeClasses(
                          bubble.speakerBadge
                        )}`}
                      >
                        {bubble.speakerBadge}
                      </span>
                    )}
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-bold ${intentBadgeClasses(
                        bubble.intent
                      )}`}
                    >
                      <MessageSquare size={10} aria-hidden />
                      <span>{bubble.intentLabel}</span>
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-300 tabular-nums shrink-0">
                    {bubble.timestamp}
                  </span>
                </div>

                <div className="text-xs font-bold text-slate-100 leading-snug break-words">
                  {bubble.routeLabel}
                </div>

                <p className="text-xs text-slate-200 leading-relaxed break-words">
                  &ldquo;{bubble.message}&rdquo;
                </p>

                {bubble.linkedDecisionLabel && (
                  <div className="pt-1 border-t border-slate-800/90 text-[11px] text-slate-300 flex items-center gap-1.5 min-w-0">
                    <Bot size={12} className="text-emerald-300 shrink-0" aria-hidden />
                    <span className="truncate">
                      Linked decision: {bubble.linkedDecisionLabel}
                    </span>
                  </div>
                )}
              </article>
            ))
          ))}

        {/* TAB 3: SIM ACTIONS */}
        {vm.activeTab === 'sim_actions' &&
          (vm.simActions.length === 0 ? (
            <div
              data-testid="ai-mind-empty-state"
              className="rounded-xl bg-slate-900/80 border border-slate-800 p-4 text-center text-xs text-slate-300 leading-relaxed"
            >
              {vm.emptyStateMessage}
            </div>
          ) : (
            vm.simActions.map((row) => (
              <article
                key={row.id}
                data-testid="ai-mind-sim-action-row"
                className="rounded-xl bg-slate-900/90 border border-slate-700/75 p-3 space-y-1.5 min-w-0 [overflow-wrap:anywhere]"
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-800 border border-slate-600/70 text-[11px] font-bold text-slate-100">
                      <Activity size={10} aria-hidden />
                      <span>{row.actorName}</span>
                    </span>
                    <span className="text-[11px] font-medium text-slate-300">
                      {row.actorRoleLabel}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-950 border border-slate-700 text-[10px] font-semibold text-slate-200">
                      {row.badgeLabel}
                    </span>
                    {row.brainSourceBadge && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          row.brainSourceBadge === 'Live LLM'
                            ? 'bg-emerald-500/20 text-emerald-200'
                            : 'bg-amber-500/15 text-amber-200'
                        }`}
                      >
                        {row.brainSourceBadge}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-300 tabular-nums shrink-0">
                    {row.timestamp}
                  </span>
                </div>

                <div className="text-xs font-bold text-slate-100 leading-snug break-words">
                  {row.headline}
                </div>
                <p className="text-xs text-slate-300 leading-relaxed break-words">{row.detail}</p>
                {row.outcome && (
                  <p className="text-[11px] text-emerald-200 leading-snug break-words">
                    Result: {row.outcome}
                  </p>
                )}
              </article>
            ))
          ))}
      </div>
    </section>
  );
}

export default AiMindFeedPanel;
