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
  MessageSquare,
  Pause,
  Play,
  Search,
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
            label: sanitizeHumanDisplayText(opt.label) || 'Evaluate option',
            score,
            barWidthPct: Math.max(8, score),
            chosen: Boolean(opt.chosen),
            rejectedReason: opt.chosen
              ? null
              : opt.rejectedReason
                ? sanitizeHumanDisplayText(opt.rejectedReason)
                : 'Lower priority score for current conditions.',
          };
        });

      const outcomeText = t.outcome ? sanitizeHumanDisplayText(t.outcome) : '';
      return {
        id: t.id,
        day: t.day,
        hour: t.hour,
        timestamp: formatAiTimestamp(t.day, t.hour),
        actorId: t.actorId,
        actorName: sanitizeHumanDisplayText(t.actorName) || 'Leader AI',
        actorRoleLabel: formatActorRoleLabel(t.actorRole),
        brainSource: t.brainSource,
        brainSourceBadge: formatBrainSourceLabel(t.brainSource),
        category: t.category,
        categoryLabel: formatCategoryLabel(t.category),
        situation: sanitizeHumanDisplayText(t.situation),
        options,
        decision: sanitizeHumanDisplayText(t.decision),
        actionTaken: sanitizeHumanDisplayText(t.actionTaken),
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
    const speakerName = sanitizeHumanDisplayText(d.speakerName) || 'Colonist';
    const speakerRoleLabel = sanitizeHumanDisplayText(d.speakerRole) || 'Specialist';
    const targetName = sanitizeHumanDisplayText(d.targetName) || 'Leader AI';
    const linkedThought = d.linkedDecisionId != null ? thoughtById.get(d.linkedDecisionId) : undefined;
    return {
      id: d.id,
      day: d.day,
      hour: d.hour,
      timestamp: formatAiTimestamp(d.day, d.hour),
      speakerId: d.speakerId,
      speakerName,
      speakerRoleLabel,
      targetName,
      routeLabel: `${formatSpeakerHeader(speakerName, speakerRoleLabel)} -> ${targetName}`,
      intent: d.intent,
      intentLabel: formatDialogueIntentLabel(d.intent),
      message: sanitizeHumanDisplayText(d.message),
      linkedDecisionId: d.linkedDecisionId ?? null,
      linkedDecisionLabel: linkedThought ? sanitizeHumanDisplayText(linkedThought.decision) : null,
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
      actorName: sanitizeHumanDisplayText(t.actorName) || 'Leader AI',
      actorRoleLabel: formatActorRoleLabel(t.actorRole),
      kind: 'decision',
      badgeLabel: formatCategoryLabel(t.category),
      headline: sanitizeHumanDisplayText(t.decision),
      detail: sanitizeHumanDisplayText(t.actionTaken),
      outcome: t.outcome ? sanitizeHumanDisplayText(t.outcome) : null,
      brainSourceBadge: formatBrainSourceLabel(t.brainSource),
    })),
    ...filtered.dialogues.map((d): AiMindSimActionRowView => {
      const targetName = sanitizeHumanDisplayText(d.targetName) || 'Leader AI';
      const intentLabel = formatDialogueIntentLabel(d.intent);
      return {
        id: `dialogue-${d.id}`,
        entryId: d.id,
        day: d.day,
        hour: d.hour,
        timestamp: formatAiTimestamp(d.day, d.hour),
        actorId: d.speakerId,
        actorName: sanitizeHumanDisplayText(d.speakerName) || 'Colonist',
        actorRoleLabel: sanitizeHumanDisplayText(d.speakerRole) || 'Specialist',
        kind: 'dialogue',
        badgeLabel: intentLabel,
        headline: `${intentLabel} to ${targetName}`,
        detail: sanitizeHumanDisplayText(d.message),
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
  };
  wave43DynastyInnov?: unknown;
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
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  const base = sanitizeHumanDisplayText(trimmed);
  const deSnaked = base.replace(/\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/gi, (token) => {
    const cleaned = token
      .replace(/^w\d+_col_\d+$/i, 'Colonist')
      .replace(/^pawn_\d+$/i, 'Colonist')
      .replace(/^col_\d+$/i, 'Colonist')
      .replace(/_/g, ' ');
    return titleCaseWave44Words(cleaned);
  });
  const collapsed = deSnaked.replace(/\s+/g, ' ').trim();
  return collapsed || fallback;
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

export function AiMindFeedPanel({
  stream,
  state = null,
  initialTab = 'leader_mind',
  initialInnovCategory = 'all',
  onClose,
  onSelectActor,
  className = '',
}: AiMindFeedPanelProps): React.ReactElement {
  const [activeTab, setActiveTab] = useState<AiMindFeedTab>(() => normalizeTab(initialTab));
  const [innovCategory, setInnovCategory] = useState<Wave44AiMindInnovCategory>(() =>
    normalizeWave44Category(initialInnovCategory)
  );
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
      <header className="px-3 py-2.5 bg-slate-900/95 border-b border-slate-800 flex items-center justify-between gap-2 min-w-0">
        <div className="min-w-0 flex items-center gap-2">
          <div className="h-9 w-9 rounded-xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center shrink-0">
            <Brain size={18} className="text-emerald-300" aria-hidden />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-100 leading-tight truncate">
              AI Mind &amp; Council Dialogue
            </h2>
            <p className="text-xs text-slate-300 leading-snug truncate">
              {vm.summary.totalThoughts} decisions · {vm.summary.totalDialogues} messages
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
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

      {/* Primary 3-Tab Switcher (390px zero-overflow grid) */}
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
              className={`min-h-[44px] min-w-0 px-2 py-1.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1 transition ${
                isActive
                  ? 'bg-emerald-500/20 border-emerald-400/65 text-emerald-100 shadow-sm'
                  : 'bg-slate-900 border-slate-700/80 text-slate-300 hover:text-slate-100 hover:border-slate-600'
              }`}
            >
              <span className="truncate">{tab.label}</span>
              <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-slate-950/70 text-[10px] tabular-nums text-slate-200">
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
              <h3 className="text-xs font-bold text-slate-100 truncate">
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
                <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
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
                <div className="rounded-lg bg-slate-950/75 border border-slate-800 px-2.5 py-2 space-y-0.5">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-slate-300">
                    Why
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
                <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-bold ${intentBadgeClasses(
                      bubble.intent
                    )}`}
                  >
                    <MessageSquare size={10} aria-hidden />
                    <span>{bubble.intentLabel}</span>
                  </span>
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
