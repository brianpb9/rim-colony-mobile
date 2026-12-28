import type { GameState } from '../types';

/**
 * Wave 41 — Transparent AI Mind-Reader, Decision Explainability & Inter-AI Dialogue Stream.
 *
 * Pure, deterministic (zero non-deterministic RNG), save-compact (< 5 KB) ring-buffered store
 * exposing ranked AI candidate reasoning, executed actions, outcomes, and multi-AI
 * council exchanges grounded in real colony telemetry.
 */

export const AI_THOUGHT_CAP = 40;
export const AI_DIALOGUE_CAP = 50;
export const AI_MIND_SAVE_MAX_BYTES = 4900; // Strictly < 5 KB (5000 & 5120 bytes)

export type AiActorRole = 'leader_ai' | 'crew_ai' | 'specialist' | 'steward';
export type AiBrainSource = 'llm_live' | 'tactical_brain';
export type AiThoughtCategory =
  | 'economy'
  | 'building'
  | 'defense'
  | 'diplomacy'
  | 'medical'
  | 'faith'
  | 'research'
  | 'innovation';

export type InterAiDialogueIntent =
  | 'proposal'
  | 'approval'
  | 'objection'
  | 'warning'
  | 'report'
  | 'negotiation';

export interface AiThoughtOption {
  label: string;
  score: number;
  chosen?: boolean;
  rejectedReason?: string;
}

export interface AiThoughtEntry {
  id: number;
  day: number;
  hour: number;
  actorId: string;
  actorName: string;
  actorRole: AiActorRole;
  brainSource: AiBrainSource;
  situation: string;
  optionsConsidered: AiThoughtOption[];
  decision: string;
  actionTaken: string;
  outcome?: string;
  category: AiThoughtCategory;
}

export interface InterAiDialogueTurn {
  id: number;
  day: number;
  hour: number;
  speakerId: string;
  speakerName: string;
  speakerRole: string;
  targetName: string;
  message: string;
  intent: InterAiDialogueIntent;
  linkedDecisionId?: number;
}

export interface AiMindStreamState {
  thoughts: AiThoughtEntry[];
  dialogues: InterAiDialogueTurn[];
  nextId: number;
}

export type AiThoughtInput = Omit<AiThoughtEntry, 'id'> & { id?: number };
export type InterAiDialogueInput = Omit<InterAiDialogueTurn, 'id'> & { id?: number };

export interface AiMindStreamFilter {
  actorId?: string;
  category?: AiThoughtCategory | 'all' | string;
  searchQuery?: string;
  brainSource?: AiBrainSource | 'all';
  intent?: InterAiDialogueIntent | 'all' | string;
}

export interface FilteredAiMindStream {
  thoughts: AiThoughtEntry[];
  dialogues: InterAiDialogueTurn[];
  totalThoughts: number;
  totalDialogues: number;
  matchedThoughts: number;
  matchedDialogues: number;
}

export interface ColonyTelemetrySpecialist {
  id: string;
  name: string;
  role: string;
  specialty?:
    | 'architect'
    | 'doctor'
    | 'warden'
    | 'steward'
    | 'scholar'
    | 'prophet'
    | 'quartermaster'
    | 'artisan'
    | 'crew'
    | string;
}

export interface ColonyTelemetrySnapshot {
  day?: number;
  hour?: number;
  colonyName?: string;
  season?: 'spring' | 'summer' | 'autumn' | 'winter' | string;
  weather?: string;
  population?: number;
  avgMood?: number;
  brainSource?: AiBrainSource;
  llmModelLabel?: string;
  leader?: {
    id?: string;
    name?: string;
    role?: string;
  };
  specialists?: ColonyTelemetrySpecialist[];
  resources?: {
    meals?: number;
    rawFood?: number;
    wood?: number;
    stone?: number;
    steel?: number;
    medicine?: number;
    silver?: number;
  };
  power?: {
    netW: number;
    producedW?: number;
    demandW?: number;
    batteryPct?: number;
    solarPanels?: number;
  };
  netPowerW?: number;
  injuredPawns?: Array<{
    id: string;
    name: string;
    hpPct?: number;
    severity?: string;
    bedRestDays: number;
    bleeding?: boolean;
    illness?: string;
  }>;
  raid?: {
    active: boolean;
    raiderCount: number;
    factionName?: string;
    flank?: string;
    turretCount?: number;
    armedDefenders?: number;
    demandSilver?: number;
  };
  upcomingWinterDays?: number;
  prophecy?: {
    title: string;
    daysUntil?: number;
    severity?: string;
    omenText?: string;
  };
  walls?: {
    woodWalls: number;
    stoneWalls?: number;
    stoneStock: number;
    stonecuttingUnlocked?: boolean;
  };
  market?: {
    commodity: string;
    priceMultiplier: number;
    colonyStock: number;
    silver?: number;
    traderPresent?: boolean;
  };
  techBreakthrough?: {
    techName: string;
    eraName?: string;
    unlockedFeatures?: string[];
    researcherName?: string;
    progressPct?: number;
  };
  innovationPitch?: {
    title: string;
    proposerName?: string;
    proposerId?: string;
    domain?: string;
    estimatedGain?: string;
  };
  diplomacy?: {
    factionName: string;
    goodwill: number;
    envoyProposal?: string;
    giftOption?: string;
  };
  focusTopic?:
    | 'raid'
    | 'medical'
    | 'power'
    | 'winter_prophecy'
    | 'stone_upgrade'
    | 'market'
    | 'research'
    | 'innovation'
    | 'diplomacy'
    | 'routine';
}

export interface SynthesizeCouncilOptions {
  maxExchanges?: number;
}

export interface LiveLlmCouncilDecisionPayload {
  day: number;
  hour: number;
  modelLabel?: string;
  leaderId?: string;
  leaderName?: string;
  specialistId?: string;
  specialistName?: string;
  specialistRole?: string;
  situation: string;
  optionsConsidered: AiThoughtOption[];
  decision: string;
  actionTaken: string;
  outcome?: string;
  category: AiThoughtCategory;
  specialistPrompt?: string;
  leaderReply?: string;
  specialistAck?: string;
}

const VALID_ACTOR_ROLES: readonly AiActorRole[] = [
  'leader_ai',
  'crew_ai',
  'specialist',
  'steward',
] as const;

const VALID_BRAIN_SOURCES: readonly AiBrainSource[] = [
  'llm_live',
  'tactical_brain',
] as const;

const VALID_CATEGORIES: readonly AiThoughtCategory[] = [
  'economy',
  'building',
  'defense',
  'diplomacy',
  'medical',
  'faith',
  'research',
  'innovation',
] as const;

const VALID_INTENTS: readonly InterAiDialogueIntent[] = [
  'proposal',
  'approval',
  'objection',
  'warning',
  'report',
  'negotiation',
] as const;

const KNOWN_TOKEN_LABELS: Record<string, string> = {
  leader_ai: 'Leader AI',
  crew_ai: 'Crew AI',
  llm_live: 'Live LLM',
  tactical_brain: 'Colony Brain',
  wood_wall: 'Wooden Wall',
  stone_wall: 'Stone Wall',
  wood_floor: 'Wooden Floor',
  stone_floor: 'Stone Floor',
  solar_panel: 'Solar Panel',
  med_bed: 'Medical Bed',
  prison_bed: 'Prison Bed',
  raw_food: 'Raw Food',
  cold_snap: 'Cold Snap',
  solar_flare: 'Solar Flare',
  research_bench: 'Research Bench',
  electric_smelter: 'Electric Smelter',
  deep_drill: 'Deep Drill',
  drug_lab: 'Drug Lab',
  art_bench: 'Art Bench',
  sun_lamp: 'Sun Lamp',
  hydroponics_basin: 'Hydroponics Basin',
  biofuel_refinery: 'Biofuel Refinery',
  fabrication_bench: 'Fabrication Bench',
  tool_cabinet: 'Tool Cabinet',
  multi_analyzer: 'Multi-Analyzer',
  nutrient_paste: 'Nutrient Paste Dispenser',
  machining_table: 'Machining Table',
  butcher_table: 'Butcher Table',
  sewing_table: 'Sewing Table',
  herb_bench: 'Herb Bench',
  spike_trap: 'Spike Trap',
  horseshoe_pin: 'Horseshoe Pin',
  tavern_bar: 'Frontier Tavern',
  hearth_cafe: 'Hearth Cafe',
  game_hall: 'Game Hall',
  ship_reactor: 'Ship Reactor',
  ship_beam: 'Ship Beam',
  ship_engine: 'Ship Engine',
  ship_ai_core: 'Ship AI Core',
  ship_casket: 'Cryptosleep Casket',
  medicine_craft: 'Medicine Crafting',
  precision_turrets: 'Precision Turrets',
  outlander_union: 'Outlander Union',
  starfarer_guild: 'Starfarer Guild',
  bloodclaw_pirates: 'Bloodclaw Pirates',
  mechanoid_hive: 'Mechanoid Hive',
};

const SNAKE_TOKEN_RE = /\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/g;

function toTitleWords(raw: string): string {
  return raw
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((part) => {
      const lower = part.toLowerCase();
      if (lower === 'ai') return 'AI';
      if (lower === 'llm') return 'LLM';
      if (lower === 'hp') return 'HP';
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

/**
 * Converts any accidental raw snake_case IDs into clean human-readable English text.
 */
export function sanitizeHumanDisplayText(raw: string | null | undefined): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .replace(/\s+/g, ' ')
    .trim()
    .replace(SNAKE_TOKEN_RE, (token) => {
      const known = KNOWN_TOKEN_LABELS[token];
      if (known) return known;
      const strippedPrefix = token.replace(/^(?:pawn|col|unit|actor|node|fac|item|struct)_/, '');
      if (strippedPrefix !== token && strippedPrefix.length > 0) {
        if (/^\d+$/.test(strippedPrefix)) {
          return `Colonist ${strippedPrefix}`;
        }
        return toTitleWords(strippedPrefix);
      }
      return toTitleWords(token);
    });
  return cleaned;
}

export function formatActorRoleLabel(role: string | null | undefined): string {
  switch (role) {
    case 'leader_ai':
      return 'Leader AI';
    case 'crew_ai':
      return 'Crew AI';
    case 'specialist':
      return 'Specialist';
    case 'steward':
      return 'Steward';
    default: {
      const text = sanitizeHumanDisplayText(role ?? '');
      return text || 'Colonist';
    }
  }
}

export function formatBrainSourceLabel(source: AiBrainSource | string | null | undefined): 'Live LLM' | 'Colony Brain' {
  return source === 'llm_live' ? 'Live LLM' : 'Colony Brain';
}

export function formatCategoryLabel(category: AiThoughtCategory | string | null | undefined): string {
  switch (category) {
    case 'economy':
      return 'Economy';
    case 'building':
      return 'Building';
    case 'defense':
      return 'Defense';
    case 'diplomacy':
      return 'Diplomacy';
    case 'medical':
      return 'Medical';
    case 'faith':
      return 'Faith';
    case 'research':
      return 'Research';
    case 'innovation':
      return 'Innovation';
    default:
      return sanitizeHumanDisplayText(category ?? '') || 'General';
  }
}

export function formatDialogueIntentLabel(intent: InterAiDialogueIntent | string | null | undefined): string {
  switch (intent) {
    case 'proposal':
      return 'Proposal';
    case 'approval':
      return 'Approval';
    case 'objection':
      return 'Objection';
    case 'warning':
      return 'Warning';
    case 'report':
      return 'Report';
    case 'negotiation':
      return 'Negotiation';
    default:
      return sanitizeHumanDisplayText(intent ?? '') || 'Report';
  }
}

/**
 * Formats in-game day and hour (supporting fractional hours) into `Day 14 · 11:20`.
 */
export function formatAiTimestamp(day: number, hour: number): string {
  const safeDay = Number.isFinite(day) ? Math.max(1, Math.floor(day)) : 1;
  const normalizedHour = Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 0;
  let hh = Math.floor(normalizedHour);
  let mm = Math.round((normalizedHour - hh) * 60);
  if (mm >= 60) {
    mm = 0;
    hh = (hh + 1) % 24;
  }
  const hhStr = String(hh).padStart(2, '0');
  const mmStr = String(mm).padStart(2, '0');
  return `Day ${safeDay} · ${hhStr}:${mmStr}`;
}

function clampDay(day: unknown): number {
  if (typeof day !== 'number' || !Number.isFinite(day)) return 1;
  return Math.max(1, Math.floor(day));
}

function clampHour(hour: unknown): number {
  if (typeof hour !== 'number' || !Number.isFinite(hour)) return 8;
  const wrapped = ((hour % 24) + 24) % 24;
  return Math.round(wrapped * 60) / 60;
}

function normalizeRole(role: unknown): AiActorRole {
  return VALID_ACTOR_ROLES.includes(role as AiActorRole)
    ? (role as AiActorRole)
    : 'specialist';
}

function normalizeBrainSource(source: unknown): AiBrainSource {
  return source === 'llm_live' ? 'llm_live' : 'tactical_brain';
}

function normalizeCategory(category: unknown): AiThoughtCategory {
  return VALID_CATEGORIES.includes(category as AiThoughtCategory)
    ? (category as AiThoughtCategory)
    : 'economy';
}

function normalizeIntent(intent: unknown): InterAiDialogueIntent {
  return VALID_INTENTS.includes(intent as InterAiDialogueIntent)
    ? (intent as InterAiDialogueIntent)
    : 'report';
}

function normalizeOption(opt: AiThoughtOption): AiThoughtOption {
  const score =
    typeof opt.score === 'number' && Number.isFinite(opt.score)
      ? Math.max(0, Math.min(100, Math.round(opt.score)))
      : 50;
  const normalized: AiThoughtOption = {
    label: sanitizeHumanDisplayText(opt.label) || 'Evaluate Option',
    score,
  };
  if (opt.chosen) {
    normalized.chosen = true;
  }
  if (opt.rejectedReason && !opt.chosen) {
    normalized.rejectedReason = sanitizeHumanDisplayText(opt.rejectedReason);
  }
  return normalized;
}

function normalizeThoughtRecord(raw: Partial<AiThoughtEntry>, fallbackId: number): AiThoughtEntry {
  const id =
    typeof raw.id === 'number' && Number.isFinite(raw.id) && raw.id >= 1
      ? Math.floor(raw.id)
      : fallbackId;
  const optionsConsidered = Array.isArray(raw.optionsConsidered)
    ? raw.optionsConsidered
        .filter((o): o is AiThoughtOption => Boolean(o && typeof o === 'object'))
        .slice(0, 5)
        .map(normalizeOption)
    : [];
  const entry: AiThoughtEntry = {
    id,
    day: clampDay(raw.day),
    hour: clampHour(raw.hour),
    actorId: typeof raw.actorId === 'string' && raw.actorId.trim() ? raw.actorId.trim() : 'leader',
    actorName: sanitizeHumanDisplayText(raw.actorName) || 'Leader AI',
    actorRole: normalizeRole(raw.actorRole),
    brainSource: normalizeBrainSource(raw.brainSource),
    situation: sanitizeHumanDisplayText(raw.situation) || 'Reviewed current colony status.',
    optionsConsidered,
    decision: sanitizeHumanDisplayText(raw.decision) || 'Maintain current shift plan.',
    actionTaken: sanitizeHumanDisplayText(raw.actionTaken) || 'Dispatched updated assignment.',
    category: normalizeCategory(raw.category),
  };
  if (typeof raw.outcome === 'string' && raw.outcome.trim()) {
    entry.outcome = sanitizeHumanDisplayText(raw.outcome);
  }
  return entry;
}

function normalizeDialogueRecord(
  raw: Partial<InterAiDialogueTurn>,
  fallbackId: number
): InterAiDialogueTurn {
  const id =
    typeof raw.id === 'number' && Number.isFinite(raw.id) && raw.id >= 1
      ? Math.floor(raw.id)
      : fallbackId;
  const turn: InterAiDialogueTurn = {
    id,
    day: clampDay(raw.day),
    hour: clampHour(raw.hour),
    speakerId:
      typeof raw.speakerId === 'string' && raw.speakerId.trim()
        ? raw.speakerId.trim()
        : 'specialist',
    speakerName: sanitizeHumanDisplayText(raw.speakerName) || 'Colony Specialist',
    speakerRole: sanitizeHumanDisplayText(raw.speakerRole) || 'Specialist',
    targetName: sanitizeHumanDisplayText(raw.targetName) || 'Leader AI',
    message: sanitizeHumanDisplayText(raw.message) || 'Reporting colony telemetry update.',
    intent: normalizeIntent(raw.intent),
  };
  if (typeof raw.linkedDecisionId === 'number' && Number.isFinite(raw.linkedDecisionId)) {
    turn.linkedDecisionId = Math.floor(raw.linkedDecisionId);
  }
  return turn;
}

function normalizeStream(stream: AiMindStreamState | null | undefined): AiMindStreamState {
  const rawThoughts: readonly unknown[] = Array.isArray(stream?.thoughts) ? stream.thoughts : [];
  const rawDialogues: readonly unknown[] = Array.isArray(stream?.dialogues) ? stream.dialogues : [];

  const thoughts: AiThoughtEntry[] = rawThoughts
    .filter((t): t is Partial<AiThoughtEntry> => Boolean(t && typeof t === 'object'))
    .slice(-AI_THOUGHT_CAP)
    .map((t, idx) => normalizeThoughtRecord(t, idx + 1));

  const dialogues: InterAiDialogueTurn[] = rawDialogues
    .filter((d): d is Partial<InterAiDialogueTurn> => Boolean(d && typeof d === 'object'))
    .slice(-AI_DIALOGUE_CAP)
    .map((d, idx) => normalizeDialogueRecord(d, thoughts.length + idx + 1));

  let maxId = 0;
  for (const t of thoughts) {
    if (t.id > maxId) maxId = t.id;
  }
  for (const d of dialogues) {
    if (d.id > maxId) maxId = d.id;
  }
  const nextId =
    typeof stream?.nextId === 'number' && Number.isFinite(stream.nextId) && stream.nextId > maxId
      ? Math.floor(stream.nextId)
      : maxId + 1;
  return {
    thoughts,
    dialogues,
    nextId,
  };
}

/**
 * Creates a fresh empty ring-buffered AI Mind & Inter-AI Dialogue stream.
 */
export function createAiMindStream(): AiMindStreamState {
  return {
    thoughts: [],
    dialogues: [],
    nextId: 1,
  };
}

/**
 * Purely records an AI thought/decision entry, assigning the next contiguous ID
 * and auto-trimming the ring buffer to `AI_THOUGHT_CAP` (40).
 */
export function recordAiThought(
  stream: AiMindStreamState | null | undefined,
  entry: AiThoughtInput
): AiMindStreamState {
  const base = normalizeStream(stream);
  const assignedId = base.nextId;
  const optionsConsidered = Array.isArray(entry.optionsConsidered)
    ? entry.optionsConsidered.slice(0, 5).map(normalizeOption)
    : [];

  const sanitizedEntry: AiThoughtEntry = {
    id: assignedId,
    day: clampDay(entry.day),
    hour: clampHour(entry.hour),
    actorId: typeof entry.actorId === 'string' && entry.actorId.trim() ? entry.actorId.trim() : 'leader',
    actorName: sanitizeHumanDisplayText(entry.actorName) || 'Leader AI',
    actorRole: normalizeRole(entry.actorRole),
    brainSource: normalizeBrainSource(entry.brainSource),
    situation: sanitizeHumanDisplayText(entry.situation) || 'Reviewed current colony status.',
    optionsConsidered,
    decision: sanitizeHumanDisplayText(entry.decision) || 'Maintain current shift plan.',
    actionTaken: sanitizeHumanDisplayText(entry.actionTaken) || 'Dispatched updated assignment.',
    category: normalizeCategory(entry.category),
  };

  if (typeof entry.outcome === 'string' && entry.outcome.trim()) {
    sanitizedEntry.outcome = sanitizeHumanDisplayText(entry.outcome);
  }

  const nextThoughts = [...base.thoughts, sanitizedEntry].slice(-AI_THOUGHT_CAP);

  return {
    thoughts: nextThoughts,
    dialogues: [...base.dialogues],
    nextId: assignedId + 1,
  };
}

/**
 * Purely records an inter-AI dialogue turn, assigning the next contiguous ID
 * and auto-trimming the ring buffer to `AI_DIALOGUE_CAP` (50).
 */
export function recordInterAiDialogue(
  stream: AiMindStreamState | null | undefined,
  turn: InterAiDialogueInput
): AiMindStreamState {
  const base = normalizeStream(stream);
  const assignedId = base.nextId;

  const sanitizedTurn: InterAiDialogueTurn = {
    id: assignedId,
    day: clampDay(turn.day),
    hour: clampHour(turn.hour),
    speakerId:
      typeof turn.speakerId === 'string' && turn.speakerId.trim()
        ? turn.speakerId.trim()
        : 'specialist',
    speakerName: sanitizeHumanDisplayText(turn.speakerName) || 'Colony Specialist',
    speakerRole: sanitizeHumanDisplayText(turn.speakerRole) || 'Specialist',
    targetName: sanitizeHumanDisplayText(turn.targetName) || 'Leader AI',
    message: sanitizeHumanDisplayText(turn.message) || 'Reporting colony telemetry update.',
    intent: normalizeIntent(turn.intent),
  };

  if (typeof turn.linkedDecisionId === 'number' && Number.isFinite(turn.linkedDecisionId)) {
    sanitizedTurn.linkedDecisionId = Math.floor(turn.linkedDecisionId);
  }

  const nextDialogues = [...base.dialogues, sanitizedTurn].slice(-AI_DIALOGUE_CAP);

  return {
    thoughts: [...base.thoughts],
    dialogues: nextDialogues,
    nextId: assignedId + 1,
  };
}

interface ResolvedActor {
  id: string;
  name: string;
  role: string;
}

function resolveLeader(snapshot: ColonyTelemetrySnapshot): ResolvedActor {
  const id = snapshot.leader?.id?.trim() || 'leader';
  const name = sanitizeHumanDisplayText(snapshot.leader?.name) || 'Leader AI';
  const role = sanitizeHumanDisplayText(snapshot.leader?.role) || 'Leader AI';
  return { id, name, role };
}

function resolveSpecialist(
  snapshot: ColonyTelemetrySnapshot,
  specialty: 'architect' | 'doctor' | 'warden' | 'steward' | 'scholar' | 'prophet' | 'quartermaster',
  fallback: ResolvedActor
): ResolvedActor {
  const list = Array.isArray(snapshot.specialists) ? snapshot.specialists : [];
  const exact = list.find(
    (s) =>
      s.specialty?.toLowerCase() === specialty ||
      s.role.toLowerCase().includes(specialty)
  );
  if (exact) {
    return {
      id: exact.id.trim() || fallback.id,
      name: sanitizeHumanDisplayText(exact.name) || fallback.name,
      role: sanitizeHumanDisplayText(exact.role) || fallback.role,
    };
  }
  return fallback;
}

interface DraftCouncilExchange {
  topic: NonNullable<ColonyTelemetrySnapshot['focusTopic']>;
  priority: number;
  thought: AiThoughtInput;
  dialogues: Array<Omit<InterAiDialogueInput, 'linkedDecisionId'>>;
}

function formatBrainPrefix(source: AiBrainSource, modelLabel?: string): string {
  if (source !== 'llm_live') return '';
  const cleanModel = sanitizeHumanDisplayText(modelLabel || 'GPT-6');
  return `${cleanModel} live reasoning: `;
}

function buildGroundedDraftExchanges(snapshot: ColonyTelemetrySnapshot): DraftCouncilExchange[] {
  const day = clampDay(snapshot.day ?? 1);
  const hour = clampHour(snapshot.hour ?? 10);
  const brainSource = normalizeBrainSource(snapshot.brainSource);
  const brainPrefix = formatBrainPrefix(brainSource, snapshot.llmModelLabel);
  const colonyName = sanitizeHumanDisplayText(snapshot.colonyName) || 'the colony';

  const leader = resolveLeader(snapshot);
  const architect = resolveSpecialist(snapshot, 'architect', {
    id: 'specialist-architect',
    name: 'Lina',
    role: 'Architect',
  });
  const doctor = resolveSpecialist(snapshot, 'doctor', {
    id: 'specialist-doctor',
    name: 'Dr. Soren',
    role: 'Doctor',
  });
  const warden = resolveSpecialist(snapshot, 'warden', {
    id: 'specialist-warden',
    name: 'Kael',
    role: 'Warden',
  });
  const steward = resolveSpecialist(snapshot, 'steward', {
    id: 'steward-quartermaster',
    name: 'Orin',
    role: 'Steward',
  });
  const scholar = resolveSpecialist(snapshot, 'scholar', {
    id: 'specialist-scholar',
    name: 'Veda',
    role: 'Scholar',
  });
  const prophet = resolveSpecialist(snapshot, 'prophet', {
    id: 'specialist-prophet',
    name: 'Mira',
    role: 'Chronicler',
  });

  const drafts: DraftCouncilExchange[] = [];

  // 1. Active Raid Defense
  if (snapshot.raid?.active && snapshot.raid.raiderCount > 0) {
    const raiders = Math.max(1, Math.round(snapshot.raid.raiderCount));
    const faction = sanitizeHumanDisplayText(snapshot.raid.factionName) || 'Hostile Raiders';
    const flank = sanitizeHumanDisplayText(snapshot.raid.flank) || 'North';
    const turrets = Math.max(0, Math.round(snapshot.raid.turretCount ?? 0));
    const defenders = Math.max(1, Math.round(snapshot.raid.armedDefenders ?? snapshot.population ?? 3));
    const demand = Math.max(0, Math.round(snapshot.raid.demandSilver ?? 0));
    const lowTurrets = turrets === 0;

    drafts.push({
      topic: 'raid',
      priority: 100,
      thought: {
        day,
        hour,
        actorId: leader.id,
        actorName: leader.name,
        actorRole: 'leader_ai',
        brainSource,
        category: 'defense',
        situation: `${brainPrefix}${raiders} ${faction} spotted approaching the ${flank} flank with ${defenders} armed defenders and ${turrets} active turrets.`,
        optionsConsidered: [
          {
            label: `Rally ${defenders} defenders at ${flank} choke point`,
            score: 96,
            chosen: true,
          },
          {
            label: demand > 0 ? `Pay ${demand} Silver tribute parley` : 'Offer emergency tribute parley',
            score: 54,
            rejectedReason: 'Drains silver treasury and encourages future extortion.',
          },
          {
            label: 'Shelter indoors and cede outer perimeter',
            score: 31,
            rejectedReason: 'Leaves solar grid and crop fields exposed to arson.',
          },
        ],
        decision: `Form defensive line at the ${flank} choke point and assign medical standby.`,
        actionTaken: `Rallied ${defenders} defenders to ${flank} cover and alerted ${doctor.name} for field triage.`,
        outcome: turrets > 0
          ? `${turrets} turrets and ${defenders} defenders locked down the ${flank} approach.`
          : `${defenders} defenders held cover behind barricades while non-combatants sheltered.`,
      },
      dialogues: [
        {
          day,
          hour,
          speakerId: warden.id,
          speakerName: warden.name,
          speakerRole: warden.role,
          targetName: leader.name,
          intent: 'warning',
          message: `${raiders} ${faction} are closing on the ${flank} perimeter. Requesting immediate defensive rally.`,
        },
        ...(lowTurrets
          ? [
              {
                day,
                hour,
                speakerId: architect.id,
                speakerName: architect.name,
                speakerRole: architect.role,
                targetName: leader.name,
                intent: 'objection' as const,
                message: `No turrets cover the ${flank} approach yet — keep defenders behind stone cover until the flank holds.`,
              },
            ]
          : []),
        {
          day,
          hour,
          speakerId: leader.id,
          speakerName: leader.name,
          speakerRole: leader.role,
          targetName: warden.name,
          intent: 'approval',
          message: `Approved. Hold the ${flank} choke point with ${defenders} defenders; do not pay tribute.`,
        },
        {
          day,
          hour,
          speakerId: doctor.id,
          speakerName: doctor.name,
          speakerRole: doctor.role,
          targetName: leader.name,
          intent: 'report',
          message: `Infirmary beds and bandages are staged for immediate triage once contact begins.`,
        },
      ],
    });
  }

  // 2. Injured Pawn Needing Multi-Day Bed Rest
  const injuredList = Array.isArray(snapshot.injuredPawns)
    ? snapshot.injuredPawns.filter((p) => p && (p.bedRestDays >= 1 || (p.hpPct !== undefined && p.hpPct < 75)))
    : [];
  if (injuredList.length > 0) {
    const patient = injuredList
      .slice()
      .sort((a, b) => (b.bedRestDays ?? 0) - (a.bedRestDays ?? 0) || (a.hpPct ?? 100) - (b.hpPct ?? 100))[0];
    const patientName = sanitizeHumanDisplayText(patient.name) || 'Injured Colonist';
    const restDays = Math.max(1, Math.round(patient.bedRestDays));
    const hpText = patient.hpPct !== undefined ? ` (${Math.round(patient.hpPct)}% HP)` : '';
    const condition = patient.illness
      ? sanitizeHumanDisplayText(patient.illness)
      : patient.bleeding
        ? 'active bleeding wounds'
        : sanitizeHumanDisplayText(patient.severity) || 'severe trauma';

    drafts.push({
      topic: 'medical',
      priority: 92,
      thought: {
        day,
        hour,
        actorId: leader.id,
        actorName: leader.name,
        actorRole: 'leader_ai',
        brainSource,
        category: 'medical',
        situation: `${brainPrefix}${patientName}${hpText} has ${condition} and requires ${restDays} ${restDays === 1 ? 'day' : 'days'} of uninterrupted infirmary bed rest.`,
        optionsConsidered: [
          {
            label: `Enforce ${restDays}-day bed rest and medicine reserve`,
            score: 95,
            chosen: true,
          },
          {
            label: 'Assign light indoor hauling during recovery',
            score: 46,
            rejectedReason: 'Risks wound reopening and delays full recovery.',
          },
          {
            label: 'Defer infirmary admission until evening shift',
            score: 22,
            rejectedReason: 'High risk of infection or sudden collapse.',
          },
        ],
        decision: `Admit ${patientName} for ${restDays}-day bed rest and redistribute shift duties.`,
        actionTaken: `Reserved medical bed for ${patientName}, prioritized ${doctor.name} for tending, and reassigned ${steward.name} to cover chores.`,
        outcome: `${patientName} stabilized in infirmary with ${restDays}-day recovery schedule locked in.`,
      },
      dialogues: [
        {
          day,
          hour,
          speakerId: doctor.id,
          speakerName: doctor.name,
          speakerRole: doctor.role,
          targetName: leader.name,
          intent: 'proposal',
          message: `${patientName}${hpText} suffered ${condition} and needs ${restDays} full ${restDays === 1 ? 'day' : 'days'} of bed rest. Pulling them back to work will reopen wounds.`,
        },
        {
          day,
          hour,
          speakerId: steward.id,
          speakerName: steward.name,
          speakerRole: steward.role,
          targetName: leader.name,
          intent: 'negotiation',
          message: `Hauling shifts will tighten for ${restDays} ${restDays === 1 ? 'day' : 'days'}, so I recommend pausing non-urgent masonry while ${patientName} heals.`,
        },
        {
          day,
          hour,
          speakerId: leader.id,
          speakerName: leader.name,
          speakerRole: leader.role,
          targetName: doctor.name,
          intent: 'approval',
          message: `Approved. Keep ${patientName} on strict ${restDays}-day bed rest with priority medicine; ${steward.name}, rebalance the haul roster.`,
        },
        {
          day,
          hour,
          speakerId: doctor.id,
          speakerName: doctor.name,
          speakerRole: doctor.role,
          targetName: steward.name,
          intent: 'report',
          message: `Medical bed assigned and vitals stabilized. I will clear ${patientName} after day ${day + restDays}.`,
        },
      ],
    });
  }

  // 3. Low Power / Grid Deficit
  const netW = snapshot.power?.netW ?? snapshot.netPowerW;
  const batteryPct = snapshot.power?.batteryPct;
  if (typeof netW === 'number' && Number.isFinite(netW) && (netW < 0 || (netW < 60 && (batteryPct ?? 100) < 35))) {
    const deficitW = Math.abs(Math.round(netW));
    const isDeficit = netW < 0;
    const batteryNote =
      typeof batteryPct === 'number' && Number.isFinite(batteryPct)
        ? ` and batteries are at ${Math.round(batteryPct)}%`
        : '';
    const steelStock = Math.round(snapshot.resources?.steel ?? 80);

    drafts.push({
      topic: 'power',
      priority: 88,
      thought: {
        day,
        hour,
        actorId: leader.id,
        actorName: leader.name,
        actorRole: 'leader_ai',
        brainSource,
        category: 'building',
        situation: `${brainPrefix}Colony power grid is ${isDeficit ? `in a -${deficitW}W deficit` : `running thin at +${deficitW}W`}${batteryNote} with ${steelStock} Steel available.`,
        optionsConsidered: [
          {
            label: 'Queue Solar Panel and Battery expansion',
            score: 94,
            chosen: true,
          },
          {
            label: 'Shut down workshop benches overnight',
            score: 67,
            rejectedReason: 'Temporary relief only; stalls steel and tool output.',
          },
          {
            label: 'Wait for midday sunlight recovery',
            score: 29,
            rejectedReason: 'Risks medical and turret brownouts after sunset.',
          },
        ],
        decision: 'Expand solar generation immediately and stage a reserve battery bank.',
        actionTaken: `Instructed ${architect.name} to place a new Solar Panel blueprint and asked ${steward.name} to haul steel.`,
        outcome: isDeficit
          ? `Solar expansion queued to erase the -${deficitW}W deficit before nightfall.`
          : `Grid headroom reinforced to protect workshops and defenses.`,
      },
      dialogues: [
        {
          day,
          hour,
          speakerId: architect.id,
          speakerName: architect.name,
          speakerRole: architect.role,
          targetName: leader.name,
          intent: 'warning',
          message: `Power grid just dropped to ${isDeficit ? `-${deficitW}W` : `+${deficitW}W`}${batteryNote}. We need another Solar Panel before tonight's load spikes.`,
        },
        {
          day,
          hour,
          speakerId: leader.id,
          speakerName: leader.name,
          speakerRole: leader.role,
          targetName: architect.name,
          intent: 'approval',
          message: `Build the Solar Panel now. Keep turrets and infirmary on protected circuits rather than shutting down production.`,
        },
        {
          day,
          hour,
          speakerId: warden.id,
          speakerName: warden.name,
          speakerRole: warden.role,
          targetName: architect.name,
          intent: 'report',
          message: `Perimeter turret line verified — notify me as soon as the new panel brings the grid back positive.`,
        },
      ],
    });
  }

  // 4. Upcoming Winter or Prophecy / Omen
  const winterDays = snapshot.upcomingWinterDays;
  const hasProphecy = Boolean(snapshot.prophecy?.title);
  const winterImminent =
    (typeof winterDays === 'number' && Number.isFinite(winterDays) && winterDays <= 5) ||
    (snapshot.season === 'winter' && (snapshot.resources?.meals ?? 99) < (snapshot.population ?? 4) * 3);

  if (hasProphecy || winterImminent) {
    const omenTitle = sanitizeHumanDisplayText(snapshot.prophecy?.title) || 'Early Frost Warning';
    const daysLeft = Math.max(
      1,
      Math.round(snapshot.prophecy?.daysUntil ?? winterDays ?? 3)
    );
    const meals = Math.round(snapshot.resources?.meals ?? 14);
    const wood = Math.round(snapshot.resources?.wood ?? 90);
    const category: AiThoughtCategory = hasProphecy ? 'faith' : 'economy';

    drafts.push({
      topic: 'winter_prophecy',
      priority: 82,
      thought: {
        day,
        hour,
        actorId: leader.id,
        actorName: leader.name,
        actorRole: 'leader_ai',
        brainSource,
        category,
        situation: `${brainPrefix}${hasProphecy ? `Prophecy "${omenTitle}"` : 'Winter cold front'} arrives in ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} with ${meals} Meals and ${wood} Wood in storage.`,
        optionsConsidered: [
          {
            label: 'Stockpile winter rations, fuel, and warm coats',
            score: 92,
            chosen: true,
          },
          {
            label: 'Hold an immediate morale vigil without rationing',
            score: 61,
            rejectedReason: 'Boosts spirits briefly but leaves pantry short during frost.',
          },
          {
            label: 'Continue normal summer trade schedule',
            score: 34,
            rejectedReason: 'Leaves heaters under-fueled when temperatures plunge.',
          },
        ],
        decision: `Prepare ${colonyName} for ${omenTitle} with winter meal reserves and heated quarters.`,
        actionTaken: `Directed ${steward.name} to stockpile meals and firewood while ${prophet.name} coordinates colony readiness.`,
        outcome: `Winter pantry and hearth fuel targets raised ahead of the ${daysLeft}-day window.`,
      },
      dialogues: [
        {
          day,
          hour,
          speakerId: prophet.id,
          speakerName: prophet.name,
          speakerRole: prophet.role,
          targetName: leader.name,
          intent: 'warning',
          message: `${hasProphecy ? `The "${omenTitle}" omen points to` : 'Scouts confirm'} harsh frost within ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'}. We hold only ${meals} Meals and ${wood} Wood.`,
        },
        {
          day,
          hour,
          speakerId: steward.id,
          speakerName: steward.name,
          speakerRole: steward.role,
          targetName: leader.name,
          intent: 'proposal',
          message: `If we shift two haulers to firewood and batch-cook stew today, every bunk will stay heated through the freeze.`,
        },
        {
          day,
          hour,
          speakerId: leader.id,
          speakerName: leader.name,
          speakerRole: leader.role,
          targetName: steward.name,
          intent: 'approval',
          message: `Approved. Lock in heated rations and fuel first, then hold a short hearth vigil once reserves are safe.`,
        },
      ],
    });
  }

  // 5. Wooden Walls Ready for Stone Estate Upgrade
  if (
    snapshot.walls &&
    snapshot.walls.woodWalls >= 4 &&
    snapshot.walls.stoneStock >= 40 &&
    snapshot.walls.stonecuttingUnlocked !== false
  ) {
    const woodWalls = Math.round(snapshot.walls.woodWalls);
    const stoneStock = Math.round(snapshot.walls.stoneStock);
    const stoneWalls = Math.round(snapshot.walls.stoneWalls ?? 0);

    drafts.push({
      topic: 'stone_upgrade',
      priority: 76,
      thought: {
        day,
        hour,
        actorId: leader.id,
        actorName: leader.name,
        actorRole: 'leader_ai',
        brainSource,
        category: 'building',
        situation: `${brainPrefix}${woodWalls} aging wooden walls remain vulnerable to fire while ${stoneStock} cut Stone sits ready in storage (${stoneWalls} stone walls already built).`,
        optionsConsidered: [
          {
            label: `Upgrade ${woodWalls} wooden walls to cut stone masonry`,
            score: 90,
            chosen: true,
          },
          {
            label: 'Repair wooden walls and keep stone banked',
            score: 56,
            rejectedReason: 'Wood remains flammable against raiders and dry lightning.',
          },
          {
            label: 'Spend stone on decorative courtyard paving',
            score: 38,
            rejectedReason: 'Fortified walls take priority over cosmetic flooring.',
          },
        ],
        decision: 'Phase-upgrade wooden perimeter walls to fireproof stone masonry.',
        actionTaken: `Authorized ${architect.name} to replace exposed wooden segments with stone walls while preserving a 25-stone repair reserve.`,
        outcome: `Stone estate masonry upgrade queued across the outer perimeter.`,
      },
      dialogues: [
        {
          day,
          hour,
          speakerId: architect.id,
          speakerName: architect.name,
          speakerRole: architect.role,
          targetName: leader.name,
          intent: 'proposal',
          message: `We have ${stoneStock} cut Stone stocked and ${woodWalls} flammable wooden walls left. Ready to upgrade the estate perimeter to stone.`,
        },
        {
          day,
          hour,
          speakerId: steward.id,
          speakerName: steward.name,
          speakerRole: steward.role,
          targetName: architect.name,
          intent: 'objection',
          message: `Do not empty the quarry vault completely — leave at least 25 Stone for workshop repairs.`,
        },
        {
          day,
          hour,
          speakerId: leader.id,
          speakerName: leader.name,
          speakerRole: leader.role,
          targetName: architect.name,
          intent: 'approval',
          message: `Agreed. Upgrade the wooden walls in phases using surplus stone and keep 25 Stone reserved.`,
        },
      ],
    });
  }

  // 6. Market Price Imbalance
  if (
    snapshot.market &&
    (snapshot.market.priceMultiplier >= 1.25 || snapshot.market.priceMultiplier <= 0.8)
  ) {
    const commodity = sanitizeHumanDisplayText(snapshot.market.commodity) || 'Steel';
    const mult = snapshot.market.priceMultiplier;
    const stock = Math.max(0, Math.round(snapshot.market.colonyStock));
    const isSellSpike = mult >= 1.25;
    const pctDelta = Math.abs(Math.round((mult - 1) * 100));
    const tradeAmount = isSellSpike ? Math.max(1, Math.floor(stock * 0.4)) : 15;

    drafts.push({
      topic: 'market',
      priority: 72,
      thought: {
        day,
        hour,
        actorId: leader.id,
        actorName: leader.name,
        actorRole: 'leader_ai',
        brainSource,
        category: 'economy',
        situation: `${brainPrefix}${commodity} market price is ${pctDelta}% ${isSellSpike ? 'above' : 'below'} baseline (${mult.toFixed(2)}x) with ${stock} ${commodity} in colony storage.`,
        optionsConsidered: [
          {
            label: isSellSpike
              ? `Sell ${tradeAmount} surplus ${commodity} at +${pctDelta}% premium`
              : `Buy ${tradeAmount} ${commodity} at -${pctDelta}% discount`,
            score: 89,
            chosen: true,
          },
          {
            label: 'Hold current stockpile and ignore price swing',
            score: 53,
            rejectedReason: 'Misses favorable frontier silver margin.',
          },
          {
            label: isSellSpike
              ? `Liquidate entire ${stock} ${commodity} stockpile`
              : 'Spend all silver reserves on one commodity',
            score: 27,
            rejectedReason: 'Violates colony emergency reserve floor.',
          },
        ],
        decision: isSellSpike
          ? `Sell ${tradeAmount} surplus ${commodity} while keeping emergency reserves intact.`
          : `Purchase discounted ${commodity} lot within silver budget cap.`,
        actionTaken: `Instructed ${steward.name} to execute the ${commodity} market order at ${mult.toFixed(2)}x rate.`,
        outcome: isSellSpike
          ? `Captured +${pctDelta}% price premium while protecting 60% of ${commodity} reserves.`
          : `Secured cheap ${commodity} inventory ahead of future workshop demand.`,
      },
      dialogues: [
        {
          day,
          hour,
          speakerId: steward.id,
          speakerName: steward.name,
          speakerRole: steward.role,
          targetName: leader.name,
          intent: 'proposal',
          message: `${commodity} is trading ${pctDelta}% ${isSellSpike ? 'above' : 'below'} normal (${mult.toFixed(2)}x). With ${stock} in stock, we can ${isSellSpike ? `sell ${tradeAmount} surplus units` : `buy a bargain lot`} safely.`,
        },
        {
          day,
          hour,
          speakerId: architect.id,
          speakerName: architect.name,
          speakerRole: architect.role,
          targetName: steward.name,
          intent: 'negotiation',
          message: `Keep our emergency buffer untouched so active build orders never stall.`,
        },
        {
          day,
          hour,
          speakerId: leader.id,
          speakerName: leader.name,
          speakerRole: leader.role,
          targetName: steward.name,
          intent: 'approval',
          message: `Approved. Execute the capped ${commodity} trade now and log the silver balance.`,
        },
      ],
    });
  }

  // 7. New Tech Breakthrough
  if (snapshot.techBreakthrough?.techName) {
    const techName = sanitizeHumanDisplayText(snapshot.techBreakthrough.techName);
    const eraName = sanitizeHumanDisplayText(snapshot.techBreakthrough.eraName) || 'Next Era';
    const leadScholar: ResolvedActor = snapshot.techBreakthrough.researcherName
      ? {
          id: scholar.id,
          name: sanitizeHumanDisplayText(snapshot.techBreakthrough.researcherName),
          role: scholar.role,
        }
      : scholar;
    const features = (snapshot.techBreakthrough.unlockedFeatures ?? [])
      .map(sanitizeHumanDisplayText)
      .filter(Boolean);
    const featureNote = features.length > 0 ? ` unlocking ${features.slice(0, 2).join(' and ')}` : '';

    drafts.push({
      topic: 'research',
      priority: 74,
      thought: {
        day,
        hour,
        actorId: leader.id,
        actorName: leader.name,
        actorRole: 'leader_ai',
        brainSource,
        category: 'research',
        situation: `${brainPrefix}${leadScholar.name} completed the ${techName} breakthrough (${eraName})${featureNote}.`,
        optionsConsidered: [
          {
            label: `Adopt ${techName} and queue first workshop prototype`,
            score: 93,
            chosen: true,
          },
          {
            label: 'Defer rollout until next season',
            score: 55,
            rejectedReason: 'Leaves new productivity gains unused.',
          },
          {
            label: 'Archive schematics without building',
            score: 24,
            rejectedReason: 'Stalls colony technological progress.',
          },
        ],
        decision: `Deploy ${techName} schematics immediately into colony industry.`,
        actionTaken: `Paired ${leadScholar.name} with ${architect.name} to draft the first ${techName} build order.`,
        outcome: `${techName} integrated into the active colony blueprint plan.`,
      },
      dialogues: [
        {
          day,
          hour,
          speakerId: leadScholar.id,
          speakerName: leadScholar.name,
          speakerRole: leadScholar.role,
          targetName: leader.name,
          intent: 'report',
          message: `Breakthrough complete: ${techName} is verified for ${eraName}${featureNote}.`,
        },
        {
          day,
          hour,
          speakerId: architect.id,
          speakerName: architect.name,
          speakerRole: architect.role,
          targetName: leader.name,
          intent: 'proposal',
          message: `I have space in the workshop wing to build our first ${techName} prototype today.`,
        },
        {
          day,
          hour,
          speakerId: leader.id,
          speakerName: leader.name,
          speakerRole: leader.role,
          targetName: architect.name,
          intent: 'approval',
          message: `Approved. Start the ${techName} rollout and let ${leadScholar.name} choose the next research focus.`,
        },
      ],
    });
  }

  // 8. Colonist Innovation Pitch
  if (snapshot.innovationPitch?.title) {
    const pitchTitle = sanitizeHumanDisplayText(snapshot.innovationPitch.title);
    const proposerName = sanitizeHumanDisplayText(snapshot.innovationPitch.proposerName) || scholar.name;
    const proposerId = snapshot.innovationPitch.proposerId?.trim() || scholar.id;
    const gain = sanitizeHumanDisplayText(snapshot.innovationPitch.estimatedGain) || 'faster daily output';

    drafts.push({
      topic: 'innovation',
      priority: 70,
      thought: {
        day,
        hour,
        actorId: leader.id,
        actorName: leader.name,
        actorRole: 'leader_ai',
        brainSource,
        category: 'innovation',
        situation: `${brainPrefix}${proposerName} proposed "${pitchTitle}" targeting ${gain}.`,
        optionsConsidered: [
          {
            label: `Fund prototype for "${pitchTitle}"`,
            score: 87,
            chosen: true,
          },
          {
            label: 'Table proposal for next council cycle',
            score: 52,
            rejectedReason: 'Delays efficiency boost with low material cost.',
          },
        ],
        decision: `Sponsor "${pitchTitle}" trial run under ${proposerName}.`,
        actionTaken: `Allocated workshop bench time for ${proposerName} to test "${pitchTitle}".`,
        outcome: `Prototype trial launched targeting ${gain}.`,
      },
      dialogues: [
        {
          day,
          hour,
          speakerId: proposerId,
          speakerName: proposerName,
          speakerRole: 'Innovator',
          targetName: leader.name,
          intent: 'proposal',
          message: `I drafted "${pitchTitle}" — a small workshop upgrade that should deliver ${gain}.`,
        },
        {
          day,
          hour,
          speakerId: leader.id,
          speakerName: leader.name,
          speakerRole: leader.role,
          targetName: proposerName,
          intent: 'approval',
          message: `Greenlit. Run a controlled prototype test and report the yield metrics.`,
        },
      ],
    });
  }

  // 9. Diplomacy / Envoy
  if (snapshot.diplomacy?.factionName) {
    const faction = sanitizeHumanDisplayText(snapshot.diplomacy.factionName);
    const goodwill = Math.round(snapshot.diplomacy.goodwill);
    const proposal =
      sanitizeHumanDisplayText(snapshot.diplomacy.envoyProposal) || 'mutual caravan trade pact';

    drafts.push({
      topic: 'diplomacy',
      priority: 68,
      thought: {
        day,
        hour,
        actorId: leader.id,
        actorName: leader.name,
        actorRole: 'leader_ai',
        brainSource,
        category: 'diplomacy',
        situation: `${brainPrefix}Envoy from ${faction} (goodwill ${goodwill >= 0 ? `+${goodwill}` : goodwill}) opened talks on ${proposal}.`,
        optionsConsidered: [
          {
            label: `Negotiate ${proposal} with ${faction}`,
            score: 88,
            chosen: true,
          },
          {
            label: 'Decline talks to stay isolated',
            score: 42,
            rejectedReason: 'Forfeits allied trade and emergency aid.',
          },
        ],
        decision: `Engage ${faction} in ${proposal} while maintaining perimeter watch.`,
        actionTaken: `Dispatched ${steward.name} to finalize terms with ${faction}.`,
        outcome: `Diplomatic channel with ${faction} strengthened.`,
      },
      dialogues: [
        {
          day,
          hour,
          speakerId: steward.id,
          speakerName: steward.name,
          speakerRole: steward.role,
          targetName: leader.name,
          intent: 'negotiation',
          message: `${faction} envoys are offering ${proposal}. Goodwill sits at ${goodwill >= 0 ? `+${goodwill}` : goodwill}.`,
        },
        {
          day,
          hour,
          speakerId: leader.id,
          speakerName: leader.name,
          speakerRole: leader.role,
          targetName: steward.name,
          intent: 'approval',
          message: `Accept balanced terms with ${faction} and keep caravan routes open.`,
        },
      ],
    });
  }

  // 10. Grounded Calm-Colony Routine Exchange (fallback when no acute trigger fired)
  if (drafts.length === 0) {
    const pop = Math.max(1, Math.round(snapshot.population ?? 4));
    const meals = Math.round(snapshot.resources?.meals ?? 18);
    const wood = Math.round(snapshot.resources?.wood ?? 110);
    const stone = Math.round(snapshot.resources?.stone ?? 45);
    const mood = Math.round(snapshot.avgMood ?? 74);

    drafts.push({
      topic: 'routine',
      priority: 10,
      thought: {
        day,
        hour,
        actorId: leader.id,
        actorName: leader.name,
        actorRole: 'leader_ai',
        brainSource,
        category: 'economy',
        situation: `${brainPrefix}${colonyName} is steady with ${pop} colonists, ${meals} Meals, ${wood} Wood, ${stone} Stone, and ${mood}% average mood.`,
        optionsConsidered: [
          {
            label: 'Balance pantry replenishment and workshop output',
            score: 86,
            chosen: true,
          },
          {
            label: 'Push overtime mining across all shifts',
            score: 54,
            rejectedReason: 'Reduces morale unnecessarily while stocks are healthy.',
          },
          {
            label: 'Hold full colony rest day',
            score: 49,
            rejectedReason: 'Mood is already strong at current shift cadence.',
          },
        ],
        decision: 'Maintain balanced food, timber, and workshop shifts.',
        actionTaken: `Confirmed steady shift rotation with ${steward.name} and ${architect.name}.`,
        outcome: `Daily quotas kept on pace while holding ${mood}% colony morale.`,
      },
      dialogues: [
        {
          day,
          hour,
          speakerId: steward.id,
          speakerName: steward.name,
          speakerRole: steward.role,
          targetName: leader.name,
          intent: 'report',
          message: `Pantry holds ${meals} Meals with ${wood} Wood and ${stone} Stone stored across ${pop} colonists.`,
        },
        {
          day,
          hour,
          speakerId: leader.id,
          speakerName: leader.name,
          speakerRole: leader.role,
          targetName: steward.name,
          intent: 'approval',
          message: `Keep balanced shifts running — steady growth beats overtime while mood stays at ${mood}%.`,
        },
      ],
    });
  }

  drafts.sort((a, b) => b.priority - a.priority);

  if (snapshot.focusTopic) {
    const focused = drafts.filter((d) => d.topic === snapshot.focusTopic);
    if (focused.length > 0) return focused;
  }

  return drafts;
}

/**
 * Purely converts live colony telemetry into grounded multi-turn Inter-AI Council Dialogues
 * linked to an explainable `AiThoughtEntry` with ranked candidate scores.
 * Supports both offline Colony Brain (`tactical_brain`) and live GPT-6/GPT-5.2 (`llm_live`).
 */
export function synthesizeGroundedCouncilExchange(
  stream: AiMindStreamState | null | undefined,
  snapshot: ColonyTelemetrySnapshot,
  options: SynthesizeCouncilOptions = {}
): AiMindStreamState {
  let nextStream = normalizeStream(stream);
  const maxExchanges = Math.max(1, Math.min(8, Math.floor(options.maxExchanges ?? 1)));
  const drafts = buildGroundedDraftExchanges(snapshot).slice(0, maxExchanges);

  for (const draft of drafts) {
    nextStream = recordAiThought(nextStream, draft.thought);
    const linkedDecisionId = nextStream.thoughts[nextStream.thoughts.length - 1]?.id;
    for (const turn of draft.dialogues) {
      nextStream = recordInterAiDialogue(nextStream, {
        ...turn,
        linkedDecisionId,
      });
    }
  }

  return nextStream;
}

/**
 * Seamless helper for recording a live LLM (GPT-6 / GPT-5.2) council decision and its
 * linked Leader <-> Specialist dialogue exchange with `brainSource: 'llm_live'`.
 */
export function recordLiveLlmCouncilDecision(
  stream: AiMindStreamState | null | undefined,
  payload: LiveLlmCouncilDecisionPayload
): AiMindStreamState {
  const leaderId = payload.leaderId?.trim() || 'leader';
  const leaderName = sanitizeHumanDisplayText(payload.leaderName) || 'Leader AI';
  const specialistId = payload.specialistId?.trim() || 'specialist-council';
  const specialistName = sanitizeHumanDisplayText(payload.specialistName) || 'Lina';
  const specialistRole = sanitizeHumanDisplayText(payload.specialistRole) || 'Architect';

  let nextStream = recordAiThought(stream, {
    day: payload.day,
    hour: payload.hour,
    actorId: leaderId,
    actorName: leaderName,
    actorRole: 'leader_ai',
    brainSource: 'llm_live',
    situation: payload.situation,
    optionsConsidered: payload.optionsConsidered,
    decision: payload.decision,
    actionTaken: payload.actionTaken,
    outcome: payload.outcome,
    category: payload.category,
  });

  const decisionId = nextStream.thoughts[nextStream.thoughts.length - 1]?.id;

  if (payload.specialistPrompt) {
    nextStream = recordInterAiDialogue(nextStream, {
      day: payload.day,
      hour: payload.hour,
      speakerId: specialistId,
      speakerName: specialistName,
      speakerRole: specialistRole,
      targetName: leaderName,
      message: payload.specialistPrompt,
      intent: 'proposal',
      linkedDecisionId: decisionId,
    });
  }

  nextStream = recordInterAiDialogue(nextStream, {
    day: payload.day,
    hour: payload.hour,
    speakerId: leaderId,
    speakerName: leaderName,
    speakerRole: payload.modelLabel ? `Leader AI (${sanitizeHumanDisplayText(payload.modelLabel)})` : 'Leader AI',
    targetName: specialistName,
    message: payload.leaderReply || `${payload.decision} ${payload.actionTaken}`,
    intent: 'approval',
    linkedDecisionId: decisionId,
  });

  if (payload.specialistAck) {
    nextStream = recordInterAiDialogue(nextStream, {
      day: payload.day,
      hour: payload.hour,
      speakerId: specialistId,
      speakerName: specialistName,
      speakerRole: specialistRole,
      targetName: leaderName,
      message: payload.specialistAck,
      intent: 'report',
      linkedDecisionId: decisionId,
    });
  }

  return nextStream;
}

/**
 * Pure read-only adapter extracting a `ColonyTelemetrySnapshot` from a live `GameState`
 * without mutating any game state fields.
 */
export function extractColonyTelemetrySnapshot(
  state: GameState | null | undefined,
  overrides: Partial<ColonyTelemetrySnapshot> = {}
): ColonyTelemetrySnapshot {
  if (!state) return { ...overrides };

  const colonists = Array.isArray(state.pawns)
    ? state.pawns.filter((p) => p && p.faction === 'colony' && !p.dead)
    : [];
  const raiders = Array.isArray(state.pawns)
    ? state.pawns.filter((p) => p && p.faction === 'raider' && !p.dead && !p.downed)
    : [];
  const mayor = colonists.find((p) => p.id === state.mayorId || p.isMayor);

  let woodWalls = 0;
  let stoneWalls = 0;
  let solarPanels = 0;
  let turrets = 0;

  if (Array.isArray(state.tiles)) {
    for (const row of state.tiles) {
      if (!Array.isArray(row)) continue;
      for (const tile of row) {
        const st = tile?.structure?.type;
        if (st === 'wood_wall') woodWalls++;
        else if (st === 'stone_wall') stoneWalls++;
        else if (st === 'solar_panel') solarPanels++;
        else if (st === 'turret') turrets++;
      }
    }
  }

  const injuredPawns = colonists
    .filter((p) => p.downed || p.hp < p.maxHp * 0.72 || p.bleeding > 0 || Boolean(p.illness))
    .map((p) => {
      const hpPct = p.maxHp > 0 ? Math.round((p.hp / p.maxHp) * 100) : 50;
      const bedRestDays = p.downed || hpPct < 45 ? 3 : hpPct < 65 ? 2 : 1;
      return {
        id: p.id,
        name: p.name,
        hpPct,
        bedRestDays,
        bleeding: p.bleeding > 0,
        illness: p.illness?.name,
        severity: hpPct < 45 ? 'critical wounds' : 'combat injuries',
      };
    });

  const avgMood =
    colonists.length > 0
      ? Math.round(colonists.reduce((acc, p) => acc + (p.mood ?? 70), 0) / colonists.length)
      : 70;

  const specialists: ColonyTelemetrySpecialist[] = [];
  const pickBest = (
    skill: 'construction' | 'medical' | 'shooting' | 'intellectual' | 'cooking',
    role: string,
    specialty: ColonyTelemetrySpecialist['specialty']
  ) => {
    const best = colonists
      .slice()
      .sort((a, b) => (b.skills?.[skill] ?? 0) - (a.skills?.[skill] ?? 0))[0];
    if (best) {
      specialists.push({ id: best.id, name: best.name, role, specialty });
    }
  };
  pickBest('construction', 'Architect', 'architect');
  pickBest('medical', 'Doctor', 'doctor');
  pickBest('shooting', 'Warden', 'warden');
  pickBest('intellectual', 'Scholar', 'scholar');
  pickBest('cooking', 'Steward', 'steward');

  const marketEntries = Object.entries(state.marketMultipliers ?? {}).filter(
    ([, mult]) => typeof mult === 'number' && Number.isFinite(mult) && (mult >= 1.25 || mult <= 0.8)
  );
  marketEntries.sort((a, b) => Math.abs((b[1] ?? 1) - 1) - Math.abs((a[1] ?? 1) - 1));
  const topMarket = marketEntries[0];

  const baseSnapshot: ColonyTelemetrySnapshot = {
    day: state.day,
    hour: state.hour,
    colonyName: state.colonyName,
    season: state.season,
    weather: state.weather?.type,
    population: colonists.length,
    avgMood,
    leader: mayor
      ? { id: mayor.id, name: mayor.name, role: 'Leader AI' }
      : { id: 'leader', name: 'Leader AI', role: 'Leader AI' },
    specialists,
    resources: {
      meals: state.resources?.meal ?? 0,
      rawFood: state.resources?.raw_food ?? 0,
      wood: state.resources?.wood ?? 0,
      stone: state.resources?.stone ?? 0,
      steel: state.resources?.steel ?? 0,
      medicine: state.resources?.medicine ?? 0,
      silver: state.resources?.silver ?? 0,
    },
    injuredPawns: injuredPawns.length > 0 ? injuredPawns : undefined,
    raid:
      raiders.length > 0
        ? {
            active: true,
            raiderCount: raiders.length,
            factionName: state.pendingRaidNegotiation?.factionName ?? 'Raider Warband',
            flank: state.directorState?.raidMemory?.lastEntryEdge ?? 'North',
            turretCount: turrets,
            armedDefenders: colonists.filter((p) => !p.downed && p.weapon !== 'fists').length,
            demandSilver: state.pendingRaidNegotiation?.demandSilver,
          }
        : undefined,
    walls:
      woodWalls >= 4
        ? {
            woodWalls,
            stoneWalls,
            stoneStock: state.resources?.stone ?? 0,
            stonecuttingUnlocked: Boolean(state.research?.unlocked?.stonecutting),
          }
        : undefined,
    market: topMarket
      ? {
          commodity: topMarket[0],
          priceMultiplier: topMarket[1] ?? 1,
          colonyStock:
            (state.resources as Record<string, number | undefined>)?.[topMarket[0]] ?? 0,
          silver: state.resources?.silver ?? 0,
          traderPresent: Boolean(state.trader?.available),
        }
      : undefined,
  };

  if (solarPanels === 0 && state.research?.unlocked?.electricity) {
    baseSnapshot.power = { netW: -80, batteryPct: Math.round(state.batteryCharge ?? 20), solarPanels: 0 };
  }

  return {
    ...baseSnapshot,
    ...overrides,
  };
}

function isLeaderActorMatch(actorId: string, actorRole?: string): boolean {
  const lowerId = actorId.toLowerCase();
  const lowerRole = (actorRole ?? '').toLowerCase();
  return (
    lowerId === 'leader' ||
    lowerId === 'leader_ai' ||
    lowerRole === 'leader_ai' ||
    lowerRole.includes('leader')
  );
}

/**
 * Pure filtering across both `thoughts` and `dialogues` by actor, category, brain source, intent, and search text.
 */
export function filterAiMindStream(
  stream: AiMindStreamState | null | undefined,
  filter: AiMindStreamFilter = {}
): FilteredAiMindStream {
  const base = normalizeStream(stream);
  const rawActor = filter.actorId?.trim();
  const actorFilter = rawActor && rawActor !== 'all' ? rawActor : undefined;
  const rawCategory = filter.category?.trim();
  const categoryFilter = rawCategory && rawCategory !== 'all' ? rawCategory.toLowerCase() : undefined;
  const rawBrain = filter.brainSource?.trim();
  const brainFilter = rawBrain && rawBrain !== 'all' ? rawBrain : undefined;
  const rawIntent = filter.intent?.trim();
  const intentFilter = rawIntent && rawIntent !== 'all' ? rawIntent.toLowerCase() : undefined;
  const query = filter.searchQuery?.trim().toLowerCase() || '';

  const thoughtById = new Map<number, AiThoughtEntry>();
  for (const t of base.thoughts) {
    thoughtById.set(t.id, t);
  }

  const thoughts = base.thoughts.filter((t) => {
    if (actorFilter) {
      if (actorFilter === 'leader' || actorFilter === 'leader_ai') {
        if (!isLeaderActorMatch(t.actorId, t.actorRole)) return false;
      } else if (t.actorId !== actorFilter && t.actorName.toLowerCase() !== actorFilter.toLowerCase()) {
        return false;
      }
    }
    if (categoryFilter && t.category.toLowerCase() !== categoryFilter) {
      return false;
    }
    if (brainFilter && t.brainSource !== brainFilter) {
      return false;
    }
    if (query) {
      const haystack = [
        t.actorName,
        formatActorRoleLabel(t.actorRole),
        formatBrainSourceLabel(t.brainSource),
        formatCategoryLabel(t.category),
        t.situation,
        t.decision,
        t.actionTaken,
        t.outcome ?? '',
        ...t.optionsConsidered.flatMap((o) => [o.label, o.rejectedReason ?? '']),
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });

  const dialogues = base.dialogues.filter((d) => {
    if (actorFilter) {
      if (actorFilter === 'leader' || actorFilter === 'leader_ai') {
        if (!isLeaderActorMatch(d.speakerId, d.speakerRole)) return false;
      } else if (
        d.speakerId !== actorFilter &&
        d.speakerName.toLowerCase() !== actorFilter.toLowerCase()
      ) {
        return false;
      }
    }
    if (categoryFilter) {
      const linked = d.linkedDecisionId != null ? thoughtById.get(d.linkedDecisionId) : undefined;
      if (!linked || linked.category.toLowerCase() !== categoryFilter) return false;
    }
    if (brainFilter) {
      const linked = d.linkedDecisionId != null ? thoughtById.get(d.linkedDecisionId) : undefined;
      if (!linked || linked.brainSource !== brainFilter) return false;
    }
    if (intentFilter && d.intent.toLowerCase() !== intentFilter) {
      return false;
    }
    if (query) {
      const haystack = [
        d.speakerName,
        d.speakerRole,
        d.targetName,
        formatDialogueIntentLabel(d.intent),
        d.message,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });

  return {
    thoughts,
    dialogues,
    totalThoughts: base.thoughts.length,
    totalDialogues: base.dialogues.length,
    matchedThoughts: thoughts.length,
    matchedDialogues: dialogues.length,
  };
}

/**
 * Generates a crisp, plain-English digest of AI thoughts, options considered, outcomes,
 * and inter-AI council conversations with zero raw snake_case identifiers.
 */
export function formatReadableAiDigest(stream: AiMindStreamState | null | undefined): string {
  const base = normalizeStream(stream);
  if (base.thoughts.length === 0 && base.dialogues.length === 0) {
    return 'Colony AI Mind Digest — No AI decisions or council exchanges recorded yet.';
  }

  const lines: string[] = [
    `Colony AI Mind Digest — ${base.thoughts.length} ${base.thoughts.length === 1 ? 'Decision' : 'Decisions'} · ${base.dialogues.length} Council ${base.dialogues.length === 1 ? 'Message' : 'Messages'}`,
  ];

  if (base.thoughts.length > 0) {
    lines.push('', 'Leader Mind Decisions:');
    for (const t of base.thoughts) {
      const ts = formatAiTimestamp(t.day, t.hour);
      const source = formatBrainSourceLabel(t.brainSource);
      const cat = formatCategoryLabel(t.category);
      const actor = sanitizeHumanDisplayText(t.actorName) || formatActorRoleLabel(t.actorRole);
      const optionsText = t.optionsConsidered
        .map((o) => {
          const baseOpt = `${sanitizeHumanDisplayText(o.label)} (${Math.round(o.score)})`;
          if (o.chosen) return `${baseOpt} [Chosen]`;
          if (o.rejectedReason) return `${baseOpt} [Skipped: ${sanitizeHumanDisplayText(o.rejectedReason)}]`;
          return baseOpt;
        })
        .join('; ');
      const outcomePart = t.outcome ? ` | Result: ${sanitizeHumanDisplayText(t.outcome)}` : '';
      lines.push(
        `- [${ts}] ${actor} (${source} · ${cat}): Why: ${sanitizeHumanDisplayText(t.situation)} | Options: ${optionsText || 'Direct order'} | Decision: ${sanitizeHumanDisplayText(t.decision)} | Action: ${sanitizeHumanDisplayText(t.actionTaken)}${outcomePart}`
      );
    }
  }

  if (base.dialogues.length > 0) {
    lines.push('', 'Inter-AI Council Dialogue:');
    for (const d of base.dialogues) {
      const ts = formatAiTimestamp(d.day, d.hour);
      const speaker = sanitizeHumanDisplayText(d.speakerName);
      const role = sanitizeHumanDisplayText(d.speakerRole);
      const target = sanitizeHumanDisplayText(d.targetName);
      const intent = formatDialogueIntentLabel(d.intent);
      lines.push(
        `- [${ts}] ${speaker} (${role}) -> ${target} [${intent}]: "${sanitizeHumanDisplayText(d.message)}"`
      );
    }
  }

  return lines.join('\n');
}

// ============================================================================
// Save-Compact Serialization (< 5 KB Guaranteed)
// ============================================================================

type CompactOptionTuple = [label: string, score: number, chosen?: 0 | 1, rejectedReason?: string];

type CompactThoughtTuple = [
  id: number,
  day: number,
  hourMin: number,
  actorIdIdx: number,
  actorNameIdx: number,
  roleIdx: number,
  sourceIdx: number,
  catIdx: number,
  situation: string,
  decision: string,
  actionTaken: string,
  outcome: string,
  options: CompactOptionTuple[],
];

type CompactDialogueTuple = [
  id: number,
  day: number,
  hourMin: number,
  speakerIdIdx: number,
  speakerNameIdx: number,
  speakerRoleIdx: number,
  targetNameIdx: number,
  intentIdx: number,
  message: string,
  linkedDecisionId?: number,
];

interface CompactAiMindPayload {
  v: 1;
  n: number;
  s: string[];
  t: CompactThoughtTuple[];
  d: CompactDialogueTuple[];
}

function truncateText(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

function encodePayload(
  thoughts: AiThoughtEntry[],
  dialogues: InterAiDialogueTurn[],
  nextId: number,
  maxTextLen: number,
  maxOptions: number
): string {
  const stringTable: string[] = [];
  const stringIndex = new Map<string, number>();
  const intern = (val: string): number => {
    const existing = stringIndex.get(val);
    if (existing !== undefined) return existing;
    const idx = stringTable.length;
    stringTable.push(val);
    stringIndex.set(val, idx);
    return idx;
  };

  const compactThoughts: CompactThoughtTuple[] = thoughts.map((t) => {
    const roleIdx = Math.max(0, VALID_ACTOR_ROLES.indexOf(t.actorRole));
    const sourceIdx = Math.max(0, VALID_BRAIN_SOURCES.indexOf(t.brainSource));
    const catIdx = Math.max(0, VALID_CATEGORIES.indexOf(t.category));
    const hourMin = Math.round(clampHour(t.hour) * 60);
    const opts: CompactOptionTuple[] = t.optionsConsidered.slice(0, maxOptions).map((o) => {
      const label = truncateText(o.label, Math.min(maxTextLen, 56));
      if (o.chosen) return [label, Math.round(o.score), 1];
      if (o.rejectedReason) {
        return [label, Math.round(o.score), 0, truncateText(o.rejectedReason, Math.min(maxTextLen, 56))];
      }
      return [label, Math.round(o.score)];
    });
    return [
      t.id,
      t.day,
      hourMin,
      intern(t.actorId),
      intern(t.actorName),
      roleIdx,
      sourceIdx,
      catIdx,
      truncateText(t.situation, maxTextLen),
      truncateText(t.decision, maxTextLen),
      truncateText(t.actionTaken, maxTextLen),
      t.outcome ? truncateText(t.outcome, maxTextLen) : '',
      opts,
    ];
  });

  const compactDialogues: CompactDialogueTuple[] = dialogues.map((d) => {
    const intentIdx = Math.max(0, VALID_INTENTS.indexOf(d.intent));
    const hourMin = Math.round(clampHour(d.hour) * 60);
    const tuple: CompactDialogueTuple = [
      d.id,
      d.day,
      hourMin,
      intern(d.speakerId),
      intern(d.speakerName),
      intern(d.speakerRole),
      intern(d.targetName),
      intentIdx,
      truncateText(d.message, maxTextLen),
    ];
    if (d.linkedDecisionId != null) {
      tuple.push(d.linkedDecisionId);
    }
    return tuple;
  });

  const payload: CompactAiMindPayload = {
    v: 1,
    n: nextId,
    s: stringTable,
    t: compactThoughts,
    d: compactDialogues,
  };

  return JSON.stringify(payload);
}

function utf8ByteLength(str: string): number {
  return new TextEncoder().encode(str).length;
}

/**
 * Serializes `AiMindStreamState` into a deterministic save-compact JSON string
 * strictly guaranteed to remain under 5 KB (`AI_MIND_SAVE_MAX_BYTES` = 4900 bytes).
 */
export function serializeAiMindStream(stream: AiMindStreamState | null | undefined): string {
  const base = normalizeStream(stream);
  let thoughts = base.thoughts.slice();
  let dialogues = base.dialogues.slice();

  const tiers: Array<[number, number]> = [
    [180, 4],
    [110, 3],
    [72, 2],
  ];

  let json = '';
  let activeTextLen = 72;
  let activeMaxOpts = 2;

  for (const [textLen, maxOpts] of tiers) {
    activeTextLen = textLen;
    activeMaxOpts = maxOpts;
    json = encodePayload(thoughts, dialogues, base.nextId, textLen, maxOpts);
    if (utf8ByteLength(json) <= AI_MIND_SAVE_MAX_BYTES) {
      return json;
    }
  }

  // Deterministically drop oldest entries while maintaining ~2:1 dialogue-to-thought ratio
  // so the newest complete council exchanges (decisions + linked dialogues) survive under 5 KB.
  while (utf8ByteLength(json) > AI_MIND_SAVE_MAX_BYTES && (thoughts.length > 1 || dialogues.length > 1)) {
    if (dialogues.length > thoughts.length * 2 && dialogues.length > 1) {
      dialogues = dialogues.slice(1);
    } else if (thoughts.length > 1) {
      thoughts = thoughts.slice(1);
    } else if (dialogues.length > 1) {
      dialogues = dialogues.slice(1);
    }
    json = encodePayload(thoughts, dialogues, base.nextId, activeTextLen, activeMaxOpts);
  }

  // Final safety guard if even 1 thought + 1 dialogue had oversized text
  if (utf8ByteLength(json) > AI_MIND_SAVE_MAX_BYTES) {
    json = encodePayload(thoughts.slice(-1), dialogues.slice(-1), base.nextId, 48, 2);
  }

  return json;
}

/**
 * Returns the exact UTF-8 serialized byte count of the AI Mind Stream save payload.
 */
export function getAiMindStreamSaveBytes(stream: AiMindStreamState | null | undefined): number {
  return utf8ByteLength(serializeAiMindStream(stream));
}

/**
 * Safely restores `AiMindStreamState` from either a compact serialized JSON string
 * or a plain `AiMindStreamState` object. Never throws on malformed or legacy data.
 */
export function deserializeAiMindStream(raw: unknown): AiMindStreamState {
  if (!raw) return createAiMindStream();

  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return createAiMindStream();
    }
  }

  if (!parsed || typeof parsed !== 'object') {
    return createAiMindStream();
  }

  const obj = parsed as Partial<CompactAiMindPayload & AiMindStreamState>;

  // Compact v1 format
  if (obj.v === 1 && Array.isArray(obj.s) && Array.isArray(obj.t) && Array.isArray(obj.d)) {
    const str = (idx: number): string => (typeof obj.s?.[idx] === 'string' ? obj.s[idx] : '');
    const thoughts: AiThoughtEntry[] = obj.t
      .filter((row): row is CompactThoughtTuple => Array.isArray(row) && row.length >= 13)
      .map((row) => {
        const entry: AiThoughtEntry = {
          id: Math.max(1, Math.floor(Number(row[0]) || 1)),
          day: clampDay(row[1]),
          hour: clampHour((Number(row[2]) || 0) / 60),
          actorId: str(row[3]) || 'leader',
          actorName: sanitizeHumanDisplayText(str(row[4])) || 'Leader AI',
          actorRole: VALID_ACTOR_ROLES[row[5]] ?? 'leader_ai',
          brainSource: VALID_BRAIN_SOURCES[row[6]] ?? 'tactical_brain',
          category: VALID_CATEGORIES[row[7]] ?? 'economy',
          situation: sanitizeHumanDisplayText(row[8]),
          decision: sanitizeHumanDisplayText(row[9]),
          actionTaken: sanitizeHumanDisplayText(row[10]),
          optionsConsidered: Array.isArray(row[12])
            ? row[12]
                .filter((opt): opt is CompactOptionTuple => Array.isArray(opt) && opt.length >= 2)
                .map((opt) => {
                  const res: AiThoughtOption = {
                    label: sanitizeHumanDisplayText(opt[0]),
                    score: Math.max(0, Math.min(100, Math.round(Number(opt[1]) || 0))),
                  };
                  if (opt[2] === 1) res.chosen = true;
                  if (typeof opt[3] === 'string' && opt[3]) {
                    res.rejectedReason = sanitizeHumanDisplayText(opt[3]);
                  }
                  return res;
                })
            : [],
        };
        if (typeof row[11] === 'string' && row[11].trim()) {
          entry.outcome = sanitizeHumanDisplayText(row[11]);
        }
        return entry;
      })
      .slice(-AI_THOUGHT_CAP);

    const dialogues: InterAiDialogueTurn[] = obj.d
      .filter((row): row is CompactDialogueTuple => Array.isArray(row) && row.length >= 9)
      .map((row) => {
        const turn: InterAiDialogueTurn = {
          id: Math.max(1, Math.floor(Number(row[0]) || 1)),
          day: clampDay(row[1]),
          hour: clampHour((Number(row[2]) || 0) / 60),
          speakerId: str(row[3]) || 'specialist',
          speakerName: sanitizeHumanDisplayText(str(row[4])) || 'Colony Specialist',
          speakerRole: sanitizeHumanDisplayText(str(row[5])) || 'Specialist',
          targetName: sanitizeHumanDisplayText(str(row[6])) || 'Leader AI',
          intent: VALID_INTENTS[row[7]] ?? 'report',
          message: sanitizeHumanDisplayText(row[8]),
        };
        if (typeof row[9] === 'number' && Number.isFinite(row[9])) {
          turn.linkedDecisionId = Math.floor(row[9]);
        }
        return turn;
      })
      .slice(-AI_DIALOGUE_CAP);

    return normalizeStream({
      thoughts,
      dialogues,
      nextId: typeof obj.n === 'number' && Number.isFinite(obj.n) ? Math.floor(obj.n) : 1,
    });
  }

  // Raw full AiMindStreamState fallback
  return normalizeStream(obj as AiMindStreamState);
}
