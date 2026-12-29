import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Flame,
  Globe,
  HeartHandshake,
  Radio,
  Rocket,
  Shield,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  getCivDirectives,
  getCouncilFeed,
  sanitizeCouncilText,
  type ActiveCivDirectivesView,
  type CouncilFeedEntry,
  type CrewMoraleVenue,
  type DistrictFocus,
} from '../game/ai/adviser';
import { handsFreeActive, type LivingEvent } from '../game/ai/living';
import { analyzeAllRooms } from '../game/ai/roomDynamics';
import { isAtCamp } from '../game/character/journey';
import { getColonyIndex } from '../game/colonyIndex';
import { COLONIST_FIRST_NAMES, SECONDS_PER_DAY } from '../game/constants';
import type { MortalChoiceRecord } from '../game/combat/tacticalMedicine17';
import { listTrackedItems, type TrackedItem } from '../game/production/itemLineage';
import { peekPawnPsychology } from '../game/social/social';
import type { SocietyLegacy16State } from '../game/social/societyLegacy16';
import {
  STORYTELLER_PERSONA_LABELS,
  STORYTELLER_RESOURCE_KEYS,
  STORYTELLER_RESOURCE_LABELS,
  checkResourceShortfall,
  deserializeDynamicStoryteller,
  getActiveEventChoices,
  getStorytellerActiveModifiers,
  resolveStorytellerEvent,
  serializeDynamicStoryteller,
  type DynamicStorytellerState,
  type StorytellerResolutionResult,
  type StorytellerResourceMap,
  type StorytellerResourcePool,
} from '../game/systems/dynamicStoryteller';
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
import type { EventHistoryEntry, GameState, Pawn, StructureType } from '../game/types';
import { newsOf, newsTopics } from '../game/world/campNews';
import type {
  DynamicHistfig,
  GeopoliticsLegacy17State,
  LodgingGuest,
  WorldStateFlagRecord,
} from '../game/world/geopoliticsLegacy17';

export type LiveDramaCategory = 'ai' | 'drama' | 'world';
export type LiveDramaFilter = 'all' | LiveDramaCategory;
export type LiveDramaTone = 'info' | 'good' | 'warn' | 'danger';

export const MAX_LIVE_DRAMA_ENTRIES = 18;

export const LIVE_DRAMA_FILTERS: readonly {
  id: LiveDramaFilter;
  label: string;
  shortLabel: string;
}[] = [
  { id: 'all', label: 'All', shortLabel: 'All' },
  { id: 'ai', label: 'AI Mind', shortLabel: 'AI Mind' },
  { id: 'drama', label: 'Drama & Bonds', shortLabel: 'Drama' },
  { id: 'world', label: 'World & Civ', shortLabel: 'World' },
] as const;

export interface LiveDramaEntry {
  id: string;
  category: LiveDramaCategory;
  badge: string;
  headline: string;
  detail: string;
  tone: LiveDramaTone;
  day: number;
  simTime: number;
  actorId?: string;
  focusX?: number;
  focusY?: number;
  followTarget: string | null;
  source: string;
}

export interface LiveDramaSummary {
  entries: LiveDramaEntry[];
  latest: LiveDramaEntry | null;
  counts: {
    all: number;
    ai: number;
    drama: number;
    world: number;
  };
  autopilotActive: boolean;
}

export interface Wave47StorytellerChoiceChipView {
  id: string;
  label: string;
  description: string;
  costLabel: string;
  affordable: boolean;
  shortfallText: string | null;
  moraleDelta: number;
  tensionDelta: number;
  diplomacyDelta: number;
}

export interface Wave47StorytellerRibbonViewModel {
  available: boolean;
  mode: 'none' | 'pending_banner' | 'resolved_headline';
  autopilotActive: boolean;
  personaLabel: string;
  colonyTension: number;
  eventsResolved: number;
  activeRumorsCount: number;
  activeRumorFactions: string[];
  pendingEvent: {
    eventId: string;
    title: string;
    summary: string;
    severity: 'low' | 'medium' | 'high';
    triggeredDay: number;
    expiresOnDay: number;
    subjectName: string;
    factionName: string;
    choices: Wave47StorytellerChoiceChipView[];
  } | null;
  latestResolved: {
    day: number;
    title: string;
    summary: string;
    headline: string;
  } | null;
  tickerHeadline: string | null;
  tickerDetail: string | null;
}

export type Wave54DramaPriorityKind =
  | 'crusade_ultimatum'
  | 'daughter_raid_distress'
  | 'storyteller_surprise'
  | 'town_festival'
  | 'exoplanet_arrival';

export interface Wave54DramaPriorityPillView {
  id: string;
  kind: Wave54DramaPriorityKind;
  tone: LiveDramaTone;
  urgency: number;
  badgeLabel: string;
  pillLabel: string;
  shortPillLabel: string;
  detail: string;
  day: number;
  countdownDays: number | null;
  worldNumber?: number;
}

export interface Wave54DramaPriorityBadgeResult {
  active: boolean;
  primary: Wave54DramaPriorityPillView | null;
  badges: Wave54DramaPriorityPillView[];
  urgentCount: number;
  hasCrusadeUltimatum: boolean;
  hasActiveFestival: boolean;
  hasDaughterRaidDistress: boolean;
  hasExoplanetArrival: boolean;
  hasStorytellerSurprise: boolean;
}

interface OptionalRuntimeCouncilEntry {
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
  strategicNote?: string;
  directiveSummary?: string;
}

type StateWithOptionalSubsystems = GameState & {
  societyLegacy16?: Partial<SocietyLegacy16State>;
  geopoliticsLegacy17?: Partial<GeopoliticsLegacy17State>;
  councilFeed?: OptionalRuntimeCouncilEntry[];
  phoneBrain?: {
    councilFeed?: OptionalRuntimeCouncilEntry[];
  };
  livingExpansion?: {
    version?: number;
    lastExpansionDay?: number;
    storyteller?: unknown;
    rivalGeopolitics?: unknown;
    townMemoirs?: unknown;
    offworld?: unknown;
    activeExoplanet?: unknown;
    alienAscension?: unknown;
    ideoligion?: {
      matriarch?: {
        standing?: number;
      };
    };
    [key: string]: unknown;
  };
  wave47Storyteller?: unknown;
  wave50Offworld?: unknown;
};

const DISTRICT_FOCUS_LABELS: Record<DistrictFocus, string> = {
  production_hall: 'Workshop Hall',
  tavern: 'Frontier Tavern',
  hearth_cafe: 'Hearth Cafe',
  entertainment: 'Entertainment Hall',
  fortify: 'Fortify Perimeter',
  balanced: 'Balanced Growth',
};

const MORALE_VENUE_LABELS: Record<CrewMoraleVenue, string> = {
  tavern: 'Frontier Tavern',
  hearth_cafe: 'Hearth Cafe',
  entertainment: 'Entertainment Hall',
  auto: 'Social Venue',
};

const COPING_LABELS: Record<string, string> = {
  comfort_eating: 'Comfort Eating',
  confiding: 'Confiding in Friends',
  journaling: 'Private Journaling',
  athletic_sparring: 'Sparring Drills',
  solitude_retreat: 'Solitude Retreat',
  revelry: 'Tavern Revelry',
  flagellant_grit: 'Stoic Endurance',
  hide_in_room: 'Withdrawn in Quarters',
  daze: 'Dazed Wander',
  food_binge: 'Pantry Binge',
  tantrum: 'Outburst',
};

const SECRET_KIND_LABELS: Record<string, string> = {
  theft: 'Skimmed Supplies',
  affair: 'Hidden Affair',
  sabotage: 'Quiet Sabotage',
  cowardice: 'Deserted Post',
  forged_ledger: 'Forged Ledger',
  forbidden_rite: 'Forbidden Rite',
  hidden_debt: 'Hidden Debt',
  smuggling: 'Smuggled Goods',
};

const SKILL_LABELS: Record<string, string> = {
  construction: 'Builder',
  cooking: 'Cook',
  growing: 'Grower',
  mining: 'Miner',
  medical: 'Medic',
  intellectual: 'Scholar',
  social: 'Envoy',
  shooting: 'Marksman',
  melee: 'Guard',
  crafting: 'Artisan',
};

const PRODUCTION_STATION_TYPES: readonly StructureType[] = [
  'forge',
  'mill',
  'sewing_table',
  'herb_bench',
  'loom',
];

const DRAMA_EVENT_REGEX =
  /\b(romance|lover|lovers|rival|rivalry|gossip|rumor|secret|hook|blackmail|coping|stress|break|breakdown|mortal|sacrifice|maimed|bond|bonded|feud|affair|marri|wedding|divorce|grief|memorial|quarrel|argument|duel|betray|owed|favor|dilemma|trial|strike|dispute|storylet|friend|jealous|reconcil|insult|confid|heart)\b/i;

const WORLD_EVENT_REGEX =
  /\b(tavern|cafe|workshop|entertainment|rec hall|heirloom|masterwork|legendary|frontier inn|inn guest|traveller|traveler|caravan|histfig|world state|world shift|corridor|faction|treaty|expedition|district|settlement|warlord|warden|market|trade|guild|coalition|envoy)\b/i;

const TONE_RANK: Record<LiveDramaTone, number> = {
  danger: 4,
  warn: 3,
  good: 2,
  info: 1,
};

const EXTRA_COLONIST_NAMES = [
  'Mara',
  'Torin',
  'Halen',
  'Taro',
  'Wren',
  'Sari',
  'Maren',
  'Lyra',
  'Dane',
  'Sol',
] as const;

const KNOWN_COLONIST_NAME_MAP: ReadonlyMap<string, string> = new Map(
  [...COLONIST_FIRST_NAMES, ...EXTRA_COLONIST_NAMES].map((name) => [name.toLowerCase(), name])
);

const NON_PROPER_NOUN_AFTER_PREP = new Set<string>([
  'a', 'an', 'the', 'their', 'his', 'her', 'its', 'our', 'my', 'your', 'this', 'that',
  'these', 'those', 'some', 'any', 'no', 'all', 'both', 'each', 'more', 'most', 'other',
  'another', 'new', 'old', 'low', 'high', 'active', 'lasting', 'quiet', 'warm', 'cold',
  'strict', 'shared', 'heavy', 'light', 'fresh', 'local', 'good', 'bad', 'big', 'small',
  'better', 'worse', 'camp', 'colony', 'crew', 'bed', 'beds', 'work', 'sleep', 'rest',
  'eat', 'cook', 'cooking', 'build', 'building', 'haul', 'hauling', 'mine', 'mining',
  'grow', 'growing', 'craft', 'crafting', 'tend', 'tending', 'heal', 'healing', 'hunt',
  'hunting', 'fight', 'fighting', 'guard', 'guarding', 'patrol', 'patrolling', 'trade',
  'trading', 'shelter', 'safety', 'cover', 'hearth', 'tavern', 'cafe', 'workshop', 'hall',
  'pantry', 'storeroom', 'infirmary', 'clinic', 'field', 'fields', 'river', 'forest',
  'ridge', 'corridor', 'winter', 'frost', 'storm', 'rain', 'fire', 'food', 'meals', 'meal',
  'wood', 'steel', 'stone', 'silver', 'medicine', 'supplies', 'rations', 'goods', 'wounds',
  'injury', 'stress', 'grief', 'fear', 'anger', 'hunger', 'exhaustion', 'fatigue', 'illness',
  'bleeding', 'friends', 'friend', 'rivals', 'rival', 'allies', 'ally', 'teammates',
  'teammate', 'neighbors', 'neighbor', 'settlers', 'settler', 'colonists', 'colonist',
  'guests', 'guest', 'visitors', 'visitor', 'raiders', 'raider', 'hostiles', 'enemies',
  'wildlife', 'home', 'town', 'village', 'outpost', 'frontier', 'day', 'night', 'dawn',
  'dusk', 'morning', 'evening', 'keep', 'make', 'get', 'go', 'stay', 'help', 'save', 'find',
  'seek', 'join', 'leave', 'return', 'reach', 'finish', 'start', 'stop', 'hold', 'wait',
  'watch', 'check', 'defend', 'protect', 'repair', 'clean', 'plant', 'harvest', 'forage',
  'gather', 'carry', 'deliver', 'escort', 'rescue', 'recover', 'unwind', 'relax', 'chat',
  'talk', 'speak', 'share', 'plan', 'focus', 'boost', 'raise', 'lower', 'split', 'set',
  'run', 'move', 'walk', 'head', 'heading', 'going', 'coming', 'working', 'sleeping',
  'eating', 'resting', 'chatting', 'talking', 'helping', 'wandering', 'exploring',
  'scouting', 'meditating', 'praying', 'sparring', 'journaling', 'drinking', 'feasting',
  'celebrating', 'mourning', 'grieving', 'recovering', 'warming', 'standing', 'sitting',
  'lying', 'dying', 'living', 'surviving', 'prospering', 'everyone', 'someone', 'anyone',
  'nobody', 'yourself', 'themselves', 'himself', 'herself', 'itself', 'redacted', 'unknown',
]);

function capitalizeFirstAlpha(segment: string): string {
  if (!segment) return segment;
  if (/^[a-z]/.test(segment)) {
    // Preserve technical model IDs like gpt-4o-mini or units like 12s/day
    const firstToken = segment.split(/\s+/, 1)[0] ?? '';
    if (/\d/.test(firstToken) || firstToken.includes('/')) return segment;
    return segment.charAt(0).toUpperCase() + segment.slice(1);
  }
  return segment;
}

const WAVE54_DRAMA_TOKEN_LABELS: Readonly<Record<string, string>> = {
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
  school_desk: 'Schoolhouse',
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
  under_raid: 'Under Raid',
  alien_crash_rumor: 'Alien Crash Rumor',
  harvest_miracle_festival: 'Harvest Miracle Festival',
  rival_envoy_ultimatum: 'Rival Envoy Ultimatum',
  leader_ai: 'Leader AI',
  crew_ai: 'Crew Dialogue',
  tactical_brain: 'Colony Brain',
  llm_live: 'Live LLM',
};

/**
 * Pure display sanitizer for Live Drama Ribbon headlines, badges, and details:
 * - Redacts control chars, API keys, auth tokens, emails, and phone numbers
 * - Strips raw internal/plan/colony/pawn/event IDs (e.g. practice-2-col_my6utxic_29-2, life-96, col_*, pawn_*)
 * - Humanizes any remaining Wave 48-53 snake_case internal IDs into plain English
 * - Collapses stray middle-dot separators (`· ·`, leading/trailing `·`)
 * - Capitalizes sentence/clause starts, known colonist names, and proper nouns after with/to/from
 */
export function sanitizeDramaDisplayText(raw: string): string {
  if (typeof raw !== 'string' || !raw) return '';
  let text = sanitizeCouncilText(raw, Math.max(raw.length + 64, 400));
  text = text
    .replace(/\b(?:ghp|gho|ghu|ghs|ghr|github_pat|xoxb|xoxp|xoxa|glpat|ya29)[_-][A-Za-z0-9._-]{8,}\b/gi, '[redacted-key]')
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]{4,})?\b/g, '[redacted-token]')
    .replace(/([?&](?:api[_-]?key|apikey|key|token|access_token|secret)=)[^&\s]+/gi, '$1[redacted]')
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[redacted-email]')
    .replace(/(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?|\d{3,4}[\s.-])\d{3,4}[\s.-]\d{3,4}\b/g, '[redacted-phone]')
    // Strip internal [Histfig] / HISTFIG labels & (alive)/(dead) debug tags
    .replace(/^\s*\[histfig\]\s*(?:[:·–—-]\s*)?(?=\S)/i, '')
    .replace(/\[histfig\]/gi, 'Frontier Figure')
    .replace(/\bhistfigs\b/gi, 'Frontier Figures')
    .replace(/\bhistfig\b/gi, 'Frontier Figure')
    .replace(/\s*\(\s*(?:alive|dead)\s*\)/gi, '')
    // Strip raw internal plan/living/colony/pawn/event IDs
    .replace(/\bpractice-\d+-[a-z0-9_-]+\b/gi, '')
    .replace(
      /\b(?:life|priority|ambition|favor16|favor|family|kin|house|ring|camp-drama|frontier_birth|edict_enact|edict_repeal|behavior|rf\d+)[-_](?:[a-z0-9]+[-_])*\d+[a-z0-9_-]*\b/gi,
      ''
    )
    .replace(
      /\b(?:col|pawn|inn|raider|visitor|trader|pet|npc|actor|entity|plan|proj|project|task|job|event|ev|mem|sec|hook|claim|triad|conv|cue|news|speech|guest|histfig|corridor|city|echo)_[a-z0-9_-]+\b/gi,
      ''
    )
    .replace(/\b(?:gathering|sari_tavern|rel|owed|mentor|mark|scar|limb):[a-z0-9_-]*[\d_][a-z0-9_-]*\b/gi, '')
    // Humanize any remaining raw snake_case IDs (skipping query param keys followed by '=')
    .replace(/\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b(?!=)/gi, (token) => {
      const lower = token.toLowerCase();
      const mapped = WAVE54_DRAMA_TOKEN_LABELS[lower];
      if (mapped) return mapped;
      return lower
        .split('_')
        .filter(Boolean)
        .map((part) => (part === 'ai' ? 'AI' : part.charAt(0).toUpperCase() + part.slice(1)))
        .join(' ');
    })
    // Remove empty parentheses or brackets left after ID stripping
    .replace(/\(\s*\)|\[\s*\]/g, '')
    // Clean empty colon before a middot separator and collapse duplicate middots
    .replace(/:\s*(?=·)/g, ' ')
    .replace(/(?:\s*·\s*){2,}/g, ' · ')
    .replace(/\s*·\s*/g, ' · ')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip leading/trailing stray separators repeatedly until clean
  let prev = '';
  while (text !== prev) {
    prev = text;
    text = text
      .replace(/^\s*(?:·|•|\||[:;–—])\s*/, '')
      .replace(/\s*(?:·|•|\||[:;–—]|\s-)\s*$/, '')
      .trim();
  }
  if (!text) return '';

  // Strip stray trailing numeric IDs after sentence punctuation (e.g. "owes a shift. 77" -> "owes a shift.")
  text = text
    .replace(/(?<=[.!?])\s+\d{1,4}(?=\s*(?:·|$))/g, '')
    .replace(/(?<=[.!?])\s+\d{1,4}$/, '')
    .trim();
  if (!text) return '';

  // Capitalize known colonist names appearing in lowercase
  text = text.replace(/\b([a-z][a-z'-]{1,})\b/g, (word) => {
    const known = KNOWN_COLONIST_NAME_MAP.get(word);
    return known ?? word;
  });

  // Capitalize proper nouns following "with " / "to " / "from " (e.g. "chatting with raya" -> "Chatting with Raya")
  text = text.replace(/\b(with|to|from)\s+([a-z][a-z'-]{1,})\b/gi, (match, prep: string, word: string) => {
    const lower = word.toLowerCase();
    if (KNOWN_COLONIST_NAME_MAP.has(lower)) {
      return `${prep} ${KNOWN_COLONIST_NAME_MAP.get(lower)!}`;
    }
    if (NON_PROPER_NOUN_AFTER_PREP.has(lower)) return match;
    return `${prep} ${word.charAt(0).toUpperCase() + word.slice(1)}`;
  });

  // Capitalize sentence start and clause starts after · or :
  text = text
    .split(' · ')
    .map((part) => {
      const trimmed = part.trim();
      if (!trimmed) return '';
      const withColonCap = trimmed.replace(/(:\s+)([a-z][a-z'-]*)/g, (_m, sep: string, word: string) => {
        if (/\d/.test(word) || word.includes('/')) return `${sep}${word}`;
        return `${sep}${word.charAt(0).toUpperCase() + word.slice(1)}`;
      });
      return capitalizeFirstAlpha(withColonCap);
    })
    .filter(Boolean)
    .join(' · ');

  return text.replace(/\s+/g, ' ').trim();
}

/** Scrub control characters, API keys, auth tokens, emails, phone numbers, and raw internal IDs from display strings. */
export function sanitizeLiveDramaText(raw: string | undefined | null, maxLen = 140): string {
  if (typeof raw !== 'string' || !raw) return '';
  const text = sanitizeDramaDisplayText(raw);
  if (text.length <= maxLen) return text;
  return text.slice(0, Math.max(1, maxLen - 1)).trimEnd() + '…';
}

function clampDay(day: unknown, fallback: number): number {
  return typeof day === 'number' && Number.isFinite(day) ? Math.max(1, Math.floor(day)) : Math.max(1, Math.floor(fallback));
}

function dayToSimTime(state: GameState, day: number, hour = 12): number {
  const safeDay = clampDay(day, state.day);
  const safeHour = Number.isFinite(hour) ? Math.max(0, Math.min(24, hour)) : 12;
  const currentHour = Number.isFinite(state.hour) ? Math.max(0, Math.min(24, state.hour)) : 12;
  const currentDayStart = state.gameTime - (currentHour / 24) * SECONDS_PER_DAY;
  return Math.max(0, currentDayStart + (safeDay - state.day) * SECONDS_PER_DAY + (safeHour / 24) * SECONDS_PER_DAY);
}

function simTimeToDay(state: GameState, simTime: number): number {
  if (!Number.isFinite(simTime)) return clampDay(state.day, 1);
  const currentHour = Number.isFinite(state.hour) ? Math.max(0, Math.min(24, state.hour)) : 12;
  const currentDayStart = state.gameTime - (currentHour / 24) * SECONDS_PER_DAY;
  const deltaDays = Math.floor((simTime - currentDayStart) / SECONDS_PER_DAY);
  return Math.max(1, state.day + deltaDays);
}

function pawnNameMap(state: GameState): Map<string, Pawn> {
  const map = new Map<string, Pawn>();
  for (const p of state.pawns ?? []) {
    if (p?.id) map.set(p.id, p);
  }
  return map;
}

function resolveName(map: Map<string, Pawn>, id?: string, fallback = 'Colonist'): string {
  if (!id) return fallback;
  const found = map.get(id);
  return found?.name ? sanitizeLiveDramaText(found.name, 28) : fallback;
}

function resolveTarget(
  state: GameState,
  map: Map<string, Pawn>,
  actorId?: string,
  focusX?: number,
  focusY?: number
): { actorId?: string; focusX?: number; focusY?: number; followTarget: string | null } {
  const pawn = actorId ? map.get(actorId) : undefined;
  if (pawn && !pawn.dead && isAtCamp(pawn)) {
    return {
      actorId: pawn.id,
      focusX: typeof focusX === 'number' && Number.isFinite(focusX) ? focusX : pawn.x,
      focusY: typeof focusY === 'number' && Number.isFinite(focusY) ? focusY : pawn.y,
      followTarget: pawn.id,
    };
  }
  if (typeof focusX === 'number' && Number.isFinite(focusX) && typeof focusY === 'number' && Number.isFinite(focusY)) {
    return {
      actorId,
      focusX,
      focusY,
      followTarget: `place:${Number(focusX.toFixed(1))},${Number(focusY.toFixed(1))}`,
    };
  }
  return { actorId, followTarget: null };
}

function humanizeToken(raw: string | undefined, map?: Record<string, string>, fallback = 'Update'): string {
  if (!raw || !raw.trim()) return fallback;
  const key = raw.trim().toLowerCase();
  if (map && map[key]) return map[key];
  const spaced = raw.trim().replace(/[_-]+/g, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function humanizeProposalText(raw: string): string {
  const clean = sanitizeLiveDramaText(raw, 80);
  if (!clean) return 'Colony task';
  const stripped = clean.replace(/^priority:/i, 'Priority ');
  const parts = stripped.split('->').map((s) => s.trim()).filter(Boolean);
  if (parts.length >= 2) {
    const job = humanizeToken(parts[0]);
    return `${job} · ${parts[1]}`;
  }
  return humanizeToken(stripped);
}

function findPawnByName(state: GameState, nameCandidate: string): Pawn | undefined {
  const target = nameCandidate.trim().toLowerCase();
  if (!target) return undefined;
  return (state.pawns ?? []).find((p) => p.faction === 'colony' && !p.dead && p.name.toLowerCase() === target);
}

function collectAiMindEntries(
  state: GameState,
  map: Map<string, Pawn>,
  out: LiveDramaEntry[]
): void {
  // 1. Live Leader Civilizational Directives (getCivDirectives)
  const directives: ActiveCivDirectivesView | null = getCivDirectives(state);
  if (directives) {
    let headline = 'Leader · Strategy: Colony directive active';
    let speechUsedInHeadline = false;
    if (directives.districtFocus) {
      headline = `Leader · Strategy: Focus ${DISTRICT_FOCUS_LABELS[directives.districtFocus]}`;
    } else if (directives.lastQuota) {
      headline =
        directives.lastQuota.action === 'tune' && directives.lastQuota.target !== undefined
          ? `Leader · Quota: Keep ${directives.lastQuota.id} at ${directives.lastQuota.target}`
          : `Leader · Quota: Boost ${directives.lastQuota.id}`;
    } else if (directives.moralePlan) {
      headline = `Leader · Morale: Send crew to ${MORALE_VENUE_LABELS[directives.moralePlan.venue]}`;
    } else if (directives.lastLeaderSpeech) {
      headline = `Leader · Decree: "${directives.lastLeaderSpeech}"`;
      speechUsedInHeadline = true;
    }

    const detailParts: string[] = [];
    if (directives.lastLeaderSpeech && !speechUsedInHeadline) {
      detailParts.push(`"${directives.lastLeaderSpeech}"`);
    }
    if (directives.strategicNote) detailParts.push(directives.strategicNote);
    if (directives.lastQuota && directives.districtFocus) {
      detailParts.push(
        directives.lastQuota.action === 'tune' && directives.lastQuota.target !== undefined
          ? `Quota ${directives.lastQuota.id} -> ${directives.lastQuota.target}`
          : `Boost ${directives.lastQuota.id}`
      );
    }
    if (directives.moralePlan && (directives.districtFocus || directives.lastQuota)) {
      detailParts.push(`Morale via ${MORALE_VENUE_LABELS[directives.moralePlan.venue]}`);
    }
    if (directives.districtApplied > 0) {
      detailParts.push(`${directives.districtApplied} district boost${directives.districtApplied === 1 ? '' : 's'} applied`);
    }
    if (directives.moraleApplied > 0) {
      detailParts.push(`${directives.moraleApplied} morale shift${directives.moraleApplied === 1 ? '' : 's'} applied`);
    }

    out.push({
      id: `ai-civ-directive-${directives.districtFocus ?? 'active'}-${directives.until}`,
      category: 'ai',
      badge: 'Leader',
      headline: sanitizeLiveDramaText(headline, 92),
      detail: sanitizeLiveDramaText(detailParts.join(' · ') || 'Active civilizational guidance for Autopilot.', 130),
      tone: 'info',
      day: clampDay(state.day, 1),
      simTime: state.gameTime + 0.5,
      followTarget: null,
      source: 'civ_directives',
    });
  }

  // 2. Live Council Feed (getCouncilFeed + optional test/runtime state fallback)
  const opt = state as StateWithOptionalSubsystems;
  const primaryFeed: CouncilFeedEntry[] = getCouncilFeed(state);
  const feedSource: OptionalRuntimeCouncilEntry[] =
    primaryFeed.length > 0
      ? primaryFeed
      : Array.isArray(opt.councilFeed) && opt.councilFeed.length > 0
        ? opt.councilFeed
        : Array.isArray(opt.phoneBrain?.councilFeed)
          ? opt.phoneBrain.councilFeed
          : [];

  const recentFeed = feedSource.slice(-8);
  for (let i = 0; i < recentFeed.length; i++) {
    const item = recentFeed[i];
    const role = item.role === 'crew' ? 'crew' : 'leader';
    const rawProposal = sanitizeLiveDramaText(item.proposal || 'Colony task', 80);
    const arrowParts = rawProposal.split('->').map((s) => s.trim());
    const inferredActorName = item.actor || (arrowParts.length >= 2 ? arrowParts[1] : '');
    const matchedPawn = item.actorId
      ? map.get(item.actorId)
      : inferredActorName
        ? findPawnByName(state, inferredActorName)
        : undefined;

    let headline: string;
    if (role === 'crew') {
      const actorLabel = sanitizeLiveDramaText(matchedPawn?.name || inferredActorName || 'Resident', 24);
      const taskLabel = arrowParts.length >= 2 ? humanizeToken(arrowParts[0].replace(/^priority:/i, '')) : humanizeProposalText(rawProposal);
      headline = `Crew · ${actorLabel}: ${taskLabel}`;
    } else if (item.directiveSummary) {
      headline = `Leader · Strategy: ${sanitizeLiveDramaText(item.directiveSummary, 72)}`;
    } else {
      headline = `Leader · ${humanizeProposalText(rawProposal)}`;
    }

    const detailBits: string[] = [];
    if (item.strategicNote) detailBits.push(item.strategicNote);
    if (item.reason) detailBits.push(item.reason);
    const safeModel = sanitizeLiveDramaText(item.model, 28);
    if (safeModel && safeModel.toLowerCase() !== 'unknown') detailBits.push(safeModel);

    const status = item.status === 'rejected' ? 'rejected' : item.status === 'fallback' ? 'fallback' : 'applied';
    const simTime = typeof item.at === 'number' && Number.isFinite(item.at) ? item.at : state.gameTime - (recentFeed.length - i) * 0.1;
    const target = resolveTarget(state, map, matchedPawn?.id ?? item.actorId);

    out.push({
      id: `ai-council-${item.id || `${role}-${i}-${Math.round(simTime)}`}`,
      category: 'ai',
      badge: role === 'crew' ? 'Crew' : 'Leader',
      headline: sanitizeLiveDramaText(headline, 92),
      detail: sanitizeLiveDramaText(detailBits.join(' · ') || 'Validated by local colony rules.', 130),
      tone: status === 'rejected' ? 'warn' : status === 'fallback' ? 'info' : 'good',
      day: simTimeToDay(state, simTime),
      simTime,
      ...target,
      source: 'council_feed',
    });
  }

  // 3. Living Autopilot adviser decisions (state.living.events)
  const livingEvents: LivingEvent[] = state.living?.events ?? [];
  const adviserDecisions = livingEvents
    .filter((e) => e.kind === 'decision' && (e.action === 'adviser' || e.plan?.startsWith('priority-')))
    .slice(-4);
  for (const ev of adviserDecisions) {
    const actorName = resolveName(map, ev.actor, 'Crew');
    const actionLabel = ev.choice ? humanizeToken(ev.choice) : sanitizeLiveDramaText(ev.text, 56);
    const target = resolveTarget(state, map, ev.actor, ev.x, ev.y);
    out.push({
      id: `ai-living-${ev.id}`,
      category: 'ai',
      badge: 'AI Mind',
      headline: sanitizeLiveDramaText(`Crew · ${actorName}: ${actionLabel}`, 92),
      detail: sanitizeLiveDramaText(ev.why || ev.text || 'Autopilot task priority updated.', 130),
      tone: 'info',
      day: simTimeToDay(state, ev.sim),
      simTime: ev.sim,
      ...target,
      source: 'living_ai',
    });
  }

  // 4. Wave 12 Leader & Crew map proclamations (living events with action === 'council_speech')
  const councilSpeeches = livingEvents
    .filter((e) => e.action === 'council_speech' && Boolean(e.text?.trim()))
    .slice(-4);
  for (const ev of councilSpeeches) {
    const actorName = resolveName(map, ev.actor, 'Council');
    const isCrewSpeech =
      Boolean(ev.plan && /crew/i.test(ev.plan)) ||
      /\bcrew\b/i.test(ev.choice ?? '') ||
      /\bcalled out\b/i.test(ev.text);
    const badge = isCrewSpeech ? 'Crew' : 'Decree';
    const rolePrefix = isCrewSpeech ? 'Crew' : 'Leader';
    const safeSpeech = sanitizeLiveDramaText(ev.text, 84);
    if (!safeSpeech) continue;
    const headline = safeSpeech.toLowerCase().startsWith(actorName.toLowerCase())
      ? `${rolePrefix} · ${safeSpeech}`
      : `${rolePrefix} · ${actorName}: ${safeSpeech}`;
    const target = resolveTarget(state, map, ev.actor, ev.x, ev.y);
    out.push({
      id: `ai-speech-${ev.id}`,
      category: 'ai',
      badge,
      headline: sanitizeLiveDramaText(headline, 92),
      detail: sanitizeLiveDramaText(ev.why || 'Live council proclamation on the colony map.', 130),
      tone: 'info',
      day: simTimeToDay(state, ev.sim),
      simTime: ev.sim,
      ...target,
      source: 'council_speech',
    });
  }
}

function collectDramaEntries(
  state: GameState,
  map: Map<string, Pawn>,
  out: LiveDramaEntry[]
): void {
  // 1. Wildermyth Mortal Choices (pending + recent resolved)
  const mortalChoices: MortalChoiceRecord[] = state.tacticalMedicine17?.mortalChoices ?? [];
  for (const m of mortalChoices.slice(-4)) {
    const isPending = m.status === 'pending';
    const simTime = isPending
      ? Math.max(m.triggeredAt || 0, dayToSimTime(state, m.day, state.hour))
      : m.resolvedAt || m.triggeredAt || dayToSimTime(state, m.day, 14);
    const target = resolveTarget(state, map, m.pawnId);
    const outcomeLabel =
      m.chosenOutcome === 'maimed_survivor'
        ? 'Maimed Survivor'
        : m.chosenOutcome === 'last_stand_sacrifice'
          ? 'Last Stand Sacrifice'
          : m.chosenOutcome === 'narrow_rescue'
            ? 'Narrow Rescue'
            : 'Awaiting Fate';
    out.push({
      id: `drama-mortal-${m.id}`,
      category: 'drama',
      badge: 'Mortal',
      headline: sanitizeLiveDramaText(
        isPending
          ? `Mortal Choice · ${m.pawnName} faces ${m.attackerName}`
          : `Mortal Fate · ${m.pawnName} (${outcomeLabel})`,
        92
      ),
      detail: sanitizeLiveDramaText(
        isPending
          ? `Critical wound to ${humanizeToken(m.lethalSlot)} — permanent destiny choice awaits.`
          : m.heroicChronicleText || `Survived ${m.attackerName} with a lasting frontier mark.`,
        130
      ),
      tone: isPending || m.chosenOutcome === 'last_stand_sacrifice' ? 'danger' : 'warn',
      day: clampDay(m.day, state.day),
      simTime,
      ...target,
      source: 'mortal_choice',
    });
  }

  // 2. CK3 Stress & Coping Breaks (read-only peekPawnPsychology)
  const livingColonists = (state.pawns ?? []).filter((p) => p.faction === 'colony' && !p.dead && isAtCamp(p));
  let copingCount = 0;
  for (const pawn of livingColonists) {
    if (copingCount >= 4) break;
    const psych = peekPawnPsychology(pawn);
    const activeBreak = pawn.mentalBreakUntil > state.gameTime;
    const hasCoping = psych.copingTraits.length > 0;
    const hasMutation = psych.mutatedTraits.length > 0;
    if (!activeBreak && !hasCoping && !hasMutation && psych.stressLevel < 2) continue;

    copingCount += 1;
    const breakDay = clampDay(psych.lastBreakDay ?? state.day, state.day);
    const simTime = activeBreak
      ? state.gameTime - 0.25
      : dayToSimTime(state, breakDay, Math.max(0, (state.hour || 12) - 0.4));
    const latestCoping = hasCoping ? humanizeToken(psych.copingTraits[psych.copingTraits.length - 1], COPING_LABELS) : '';
    const latestMutation = hasMutation ? sanitizeLiveDramaText(psych.mutatedTraits[psych.mutatedTraits.length - 1], 28) : '';

    const headline = activeBreak
      ? `Mental Break · ${pawn.name}: ${humanizeToken(pawn.mentalBreakType ?? undefined, COPING_LABELS, 'Overwhelmed')}`
      : hasMutation
        ? `Trait Shift · ${pawn.name} became ${latestMutation}`
        : hasCoping
          ? `Coping Break · ${pawn.name}: ${latestCoping}`
          : `Stress Strain · ${pawn.name} (Level ${psych.stressLevel})`;

    const target = resolveTarget(state, map, pawn.id);
    out.push({
      id: `drama-coping-${pawn.id}-${psych.stressLevel}-${psych.copingTraits.length}-${psych.mutatedTraits.length}-${activeBreak ? 'brk' : 'ok'}`,
      category: 'drama',
      badge: activeBreak ? 'Break' : 'Stress',
      headline: sanitizeLiveDramaText(headline, 92),
      detail: sanitizeLiveDramaText(
        `Stress ${Math.round(psych.stress)}/400 · Focus ${Math.round(psych.focus)}/100${latestCoping ? ` · ${latestCoping}` : ''}`,
        130
      ),
      tone: activeBreak || psych.stressLevel >= 3 ? 'danger' : 'warn',
      day: breakDay,
      simTime,
      ...target,
      source: 'coping_break',
    });
  }

  // 3. Society Legacy 16: Secrets, Hooks, Gossip/Opinion Claims, Triad Dilemmas, Conversations, Cues (READ-ONLY)
  const soc = (state as StateWithOptionalSubsystems).societyLegacy16;
  if (soc) {
    // Active hooks
    const hooks = (soc.secretHooks ?? []).filter((h) => h.active).slice(-4);
    for (const hook of hooks) {
      const holderName = resolveName(map, hook.holderId, 'Someone');
      const targetName = resolveName(map, hook.targetId, 'a rival');
      const target = resolveTarget(state, map, hook.holderId);
      out.push({
        id: `drama-hook-${hook.id}`,
        category: 'drama',
        badge: 'Hook',
        headline: sanitizeLiveDramaText(
          `${hook.strength === 'strong' ? 'Strong Hook' : 'Weak Hook'} · ${holderName} over ${targetName}`,
          92
        ),
        detail: sanitizeLiveDramaText(hook.reason || `${holderName} holds leverage over ${targetName}.`, 130),
        tone: hook.strength === 'strong' ? 'danger' : 'warn',
        day: clampDay(hook.formedDay, state.day),
        simTime: dayToSimTime(state, hook.formedDay, 15.5),
        ...target,
        source: 'society_hook',
      });
    }

    // Secrets (lore secrets only — sanitized against keys/PII)
    const secrets = (soc.secrets ?? []).slice(-4);
    for (const sec of secrets) {
      const subjectName = resolveName(map, sec.subjectId, 'Resident');
      const target = resolveTarget(state, map, sec.subjectId);
      const witnessCount = Math.max(0, (sec.holderIds?.length ?? 1) - 1);
      out.push({
        id: `drama-secret-${sec.id}`,
        category: 'drama',
        badge: 'Secret',
        headline: sanitizeLiveDramaText(
          `${sec.revealedPublicly ? 'Exposed Secret' : 'Whispered Secret'} · ${subjectName}: ${humanizeToken(sec.kind, SECRET_KIND_LABELS)}`,
          92
        ),
        detail: sanitizeLiveDramaText(
          sec.summary || `${witnessCount} witness${witnessCount === 1 ? '' : 'es'} aware of this secret.`,
          130
        ),
        tone: sec.revealedPublicly ? 'danger' : 'warn',
        day: clampDay(state.day, 1),
        simTime: dayToSimTime(state, state.day, Math.max(0, (state.hour || 12) - 0.6)),
        ...target,
        source: 'society_secret',
      });
    }

    // Gossip / Opinion Claims
    const claims = (soc.opinionClaims ?? [])
      .filter((c) => c.status === 'active' || c.status === 'contested' || c.status === 'corroborated')
      .slice(-4);
    for (const claim of claims) {
      const targetName = resolveName(map, claim.targetId, 'Camp');
      const target = resolveTarget(state, map, claim.targetId);
      out.push({
        id: `drama-gossip-${claim.id}`,
        category: 'drama',
        badge: 'Gossip',
        headline: sanitizeLiveDramaText(
          `Gossip · ${claim.topic ? humanizeToken(claim.topic) : targetName} (${targetName})`,
          92
        ),
        detail: sanitizeLiveDramaText(claim.claimText || `Camp rumors circulating around ${targetName}.`, 130),
        tone: claim.valence < 0 ? 'warn' : 'good',
        day: clampDay(claim.originDay, state.day),
        simTime: dayToSimTime(state, claim.originDay, 14.5),
        ...target,
        source: 'society_gossip',
      });
    }

    // Triad Dilemmas
    const dilemmas = (soc.triadDilemmas ?? []).slice(-3);
    for (const d of dilemmas) {
      const a = resolveName(map, d.partyAId, 'Ally');
      const b = resolveName(map, d.partyBId, 'Rival');
      const c = resolveName(map, d.mediatorCId, 'Mediator');
      const target = resolveTarget(state, map, d.mediatorCId);
      out.push({
        id: `drama-triad-${d.id}`,
        category: 'drama',
        badge: 'Dilemma',
        headline: sanitizeLiveDramaText(`Camp Dilemma · ${d.title}`, 92),
        detail: sanitizeLiveDramaText(`${a}, ${b}, and ${c} · ${d.resolved ? 'Resolved' : 'Tension unfolding'}`, 130),
        tone: d.resolved ? 'info' : 'warn',
        day: clampDay(d.day, state.day),
        simTime: dayToSimTime(state, d.day, 15),
        ...target,
        source: 'society_triad',
      });
    }

    // Notable deep conversations
    const convs = (soc.conversations ?? [])
      .filter(
        (c) =>
          c.outcomeKind === 'conflict_escalated' ||
          c.outcomeKind === 'disagreement_exposed' ||
          c.outcomeKind === 'idea_sparked' ||
          c.outcomeKind === 'bond_deepened' ||
          Math.abs(c.opinionDeltaAtoB ?? 0) >= 5
      )
      .slice(-3);
    for (const c of convs) {
      const speaker = resolveName(map, c.speakerId, 'Colonist');
      const listener = resolveName(map, c.listenerId, 'Colonist');
      const target = resolveTarget(state, map, c.speakerId);
      const isConflict =
        c.outcomeKind === 'conflict_escalated' ||
        c.outcomeKind === 'disagreement_exposed' ||
        (c.opinionDeltaAtoB ?? 0) < 0;
      out.push({
        id: `drama-conv-${c.id}`,
        category: 'drama',
        badge: isConflict ? 'Rivalry' : 'Bond',
        headline: sanitizeLiveDramaText(
          `${speaker} & ${listener} · ${c.outcomeKind === 'idea_sparked' ? 'Sparked a shared idea' : isConflict ? 'Heated disagreement' : 'Deepened their bond'}`,
          92
        ),
        detail: sanitizeLiveDramaText(c.longTermEffect || humanizeToken(c.topic), 130),
        tone: isConflict ? 'warn' : 'good',
        day: clampDay(c.day, state.day),
        simTime: dayToSimTime(state, c.day, 13.5),
        ...target,
        source: 'society_conversation',
      });
    }

    // Observable behavioral cues
    const cues = (soc.behavioralCues ?? []).slice(-3);
    for (const cue of cues) {
      const actor = resolveName(map, cue.actorId, 'Colonist');
      const other = resolveName(map, cue.targetId, 'Colonist');
      const target = resolveTarget(state, map, cue.actorId);
      out.push({
        id: `drama-cue-${cue.id}`,
        category: 'drama',
        badge: cue.category === 'rival' ? 'Rivalry' : 'Bond',
        headline: sanitizeLiveDramaText(`${actor} & ${other} · ${cue.visibleActionText}`, 92),
        detail: sanitizeLiveDramaText(cue.outcomeEffect || `Visible ${cue.category} moment in camp.`, 130),
        tone: cue.category === 'rival' ? 'warn' : 'good',
        day: clampDay(cue.day, state.day),
        simTime: dayToSimTime(state, cue.day, 12.5),
        ...target,
        source: 'society_cue',
      });
    }
  }

  // 4. Camp News (newsOf)
  const book = newsOf(state);
  if (book?.entries?.length) {
    for (const item of book.entries.slice(0, 6)) {
      const isWorld = item.category === 'market';
      const target = resolveTarget(state, map, item.actor);
      const isSuccessionTalk =
        item.category === 'inheritance' &&
        (/\bsuccession\b/i.test(item.title) ||
          /\bsuccession\b/i.test(item.plan ?? '') ||
          /\b(?:carry camp leadership|succeed the late|clear backup|camp decisions steady)\b/i.test(item.text));
      const badge = isSuccessionTalk ? 'Leadership' : (newsTopics[item.category] ?? 'Camp');
      out.push({
        id: `news-${item.id}`,
        category: isWorld ? 'world' : 'drama',
        badge,
        headline: sanitizeLiveDramaText(item.title, 92),
        detail: sanitizeLiveDramaText(item.text, 130),
        tone: item.category === 'ring' || item.category === 'inheritance' ? 'warn' : 'info',
        day: clampDay(item.day, state.day),
        simTime: item.sim,
        ...target,
        source: 'camp_news',
      });
    }
  }

  // 5. Living social/drama events
  const livingEvents: LivingEvent[] = state.living?.events ?? [];
  const socialLiving = livingEvents
    .filter((e) => {
      if (e.action === 'council_speech') return false;
      if (e.kind === 'decision' && (e.action === 'adviser' || e.plan?.startsWith('priority-'))) return false;
      return Boolean(e.debate || e.memory || DRAMA_EVENT_REGEX.test(`${e.text} ${e.why ?? ''} ${e.plan ?? ''}`));
    })
    .slice(-5);
  for (const ev of socialLiving) {
    const actor = resolveName(map, ev.actor, 'Colony');
    const target = resolveTarget(state, map, ev.actor, ev.x, ev.y);
    const subjectText = sanitizeLiveDramaText(ev.debate ? ev.debate.revision || ev.text : ev.text, 72);
    const bodyText = sanitizeLiveDramaText(
      ev.debate ? ev.debate.exchange || ev.why || ev.after || '' : ev.why || ev.after || '',
      130
    );
    if (!subjectText && !bodyText) continue;
    const headline = ev.debate
      ? sanitizeLiveDramaText(subjectText ? `${actor} · ${subjectText}` : `${actor} · Camp priority debate`, 92)
      : sanitizeLiveDramaText(subjectText ? `${actor} · ${subjectText}` : `${actor} · Camp moment`, 92);
    const detail = ev.debate
      ? bodyText || sanitizeLiveDramaText(`${actor} weighed shifting camp priorities with the crew.`, 130)
      : bodyText || 'Emergent camp moment.';
    out.push({
      id: `drama-living-${ev.id}`,
      category: 'drama',
      badge: ev.debate ? 'Debate' : 'Drama',
      headline,
      detail,
      tone: ev.debate ? 'warn' : 'info',
      day: simTimeToDay(state, ev.sim),
      simTime: ev.sim,
      ...target,
      source: 'living_drama',
    });
  }

  // 6. Grounded Event History entries (drama + world events)
  const history: EventHistoryEntry[] = (state.eventHistory ?? []).slice(-20);
  for (const ev of history) {
    const combined = `${ev.title} ${ev.detail}`;
    const isDrama = DRAMA_EVENT_REGEX.test(combined);
    const isWorld = !isDrama && WORLD_EVENT_REGEX.test(combined);
    if (!isDrama && !isWorld) continue;
    const actorId = ev.actorId ?? ev.actorIds?.[0];
    const target = resolveTarget(state, map, actorId, ev.focusX, ev.focusY);
    out.push({
      id: `hist-${ev.id}`,
      category: isDrama ? 'drama' : 'world',
      badge: isDrama ? 'Drama' : 'World',
      headline: sanitizeLiveDramaText(ev.title, 92),
      detail: sanitizeLiveDramaText(ev.detail || ev.title, 130),
      tone: ev.severity,
      day: clampDay(ev.day, state.day),
      simTime: dayToSimTime(state, ev.day, ev.hour),
      ...target,
      source: 'event_history',
    });
  }

  // 7. Wave 47 Dynamic Storyteller Surprise Events (pure passive read — zero mutation)
  const storytellerState = decodeStorytellerPassive(state);
  if (storytellerState) {
    if (storytellerState.activeEvent) {
      const ev = storytellerState.activeEvent;
      const cleanTitle = sanitizeLiveDramaText(ev.title.replace(/_/g, ' '), 72);
      const cleanSummary = sanitizeLiveDramaText(ev.summary.replace(/_/g, ' '), 130);
      out.push({
        id: `drama-storyteller-active-${ev.eventId}`,
        category: 'drama',
        badge: 'Surprise',
        headline: sanitizeLiveDramaText(`Surprise Event · ${cleanTitle}`, 92),
        detail: cleanSummary,
        tone: ev.severity === 'high' ? 'danger' : 'warn',
        day: clampDay(ev.triggeredDay, state.day),
        simTime:
          ev.triggeredDay === state.day
            ? state.gameTime + 0.35
            : dayToSimTime(state, ev.triggeredDay, 16.5),
        followTarget: null,
        source: 'dynamic_storyteller',
      });
    }
    const recentChronicle = storytellerState.chronicle.slice(-3);
    for (let i = 0; i < recentChronicle.length; i++) {
      const item = recentChronicle[i];
      const cleanTitle = sanitizeLiveDramaText(item.title.replace(/_/g, ' '), 72);
      const cleanSummary = sanitizeLiveDramaText(item.summary.replace(/_/g, ' '), 130);
      if (!cleanTitle) continue;
      out.push({
        id: `drama-storyteller-chronicle-${item.day}-${i}`,
        category: 'drama',
        badge: 'Surprise',
        headline: sanitizeLiveDramaText(`Surprise Event · ${cleanTitle}`, 92),
        detail: cleanSummary || 'Emergent frontier turn resolved.',
        tone: 'info',
        day: clampDay(item.day, state.day),
        simTime: dayToSimTime(state, item.day, 15.8 + i * 0.05),
        followTarget: null,
        source: 'dynamic_storyteller',
      });
    }
  }
}

function firstBuiltStructureCoords(
  state: GameState,
  types: readonly StructureType[]
): { count: number; x?: number; y?: number } {
  const idx = getColonyIndex(state);
  let count = 0;
  let x: number | undefined;
  let y: number | undefined;
  for (const st of types) {
    const tiles = idx.structureTiles[st];
    if (!tiles?.length) continue;
    for (const tile of tiles) {
      if (!tile.structure || tile.structure.hp <= 0 || tile.fire || tile.designation === 'deconstruct') continue;
      count += 1;
      if (x === undefined) {
        x = tile.x + 0.5;
        y = tile.y + 0.5;
      }
    }
  }
  return { count, x, y };
}

function collectWorldCivEntries(
  state: GameState,
  map: Map<string, Pawn>,
  out: LiveDramaEntry[]
): void {
  // 1. Completed Showcase Districts (Frontier Tavern, Hearth Cafe, Workshop Hall, Entertainment Hall)
  const rooms = analyzeAllRooms(state);
  const districtSpecs: Array<{
    key: string;
    label: string;
    roomFn: string;
    structures: readonly StructureType[];
    offsetHr: number;
  }> = [
    { key: 'tavern', label: 'Frontier Tavern', roomFn: 'tavern', structures: ['tavern_bar'], offsetHr: 0.7 },
    { key: 'cafe', label: 'Hearth Cafe', roomFn: 'hearth_cafe', structures: ['hearth_cafe'], offsetHr: 0.8 },
    { key: 'workshop', label: 'Workshop Hall', roomFn: 'production_hall', structures: PRODUCTION_STATION_TYPES, offsetHr: 0.9 },
    { key: 'rec', label: 'Entertainment Hall', roomFn: 'entertainment_hall', structures: ['game_hall'], offsetHr: 1.0 },
  ];

  for (const spec of districtSpecs) {
    const matchedRooms = rooms.filter((r) => r.dynamicFunction === spec.roomFn);
    const built = firstBuiltStructureCoords(state, spec.structures);
    if (matchedRooms.length === 0 && built.count === 0) continue;
    const indoors = matchedRooms.length > 0;
    const stationCount = Math.max(matchedRooms.length, built.count);
    const target = resolveTarget(state, map, undefined, built.x, built.y);
    out.push({
      id: `world-district-${spec.key}`,
      category: 'world',
      badge: 'District',
      headline: sanitizeLiveDramaText(`District Active · ${spec.label}${indoors ? ' (Indoors)' : ''}`, 92),
      detail: sanitizeLiveDramaText(
        `${stationCount} active ${stationCount === 1 ? 'station' : 'stations'} elevating colony life.`,
        130
      ),
      tone: 'good',
      day: clampDay(state.day, 1),
      simTime: dayToSimTime(state, state.day, Math.max(0, (state.hour || 12) - spec.offsetHr)),
      ...target,
      source: 'district',
    });
  }

  // 2. Living Heirloom Masterworks (itemLineage — read-only WeakMap lookup)
  const trackedItems: TrackedItem[] = listTrackedItems(state);
  const heirlooms = trackedItems
    .filter(
      (item) =>
        item.quality === 'masterwork' ||
        item.qualityTier === 'masterwork' ||
        item.qualityTier === 'legendary' ||
        item.heirloomTier !== 'ordinary'
    )
    .sort((a, b) => b.craftedDay - a.craftedDay || b.renownScore - a.renownScore)
    .slice(0, 4);

  for (const item of heirlooms) {
    const tierLabel =
      item.qualityTier === 'legendary' || item.heirloomTier === 'legendary'
        ? 'Legendary'
        : item.qualityTier === 'masterwork' || item.quality === 'masterwork'
          ? 'Masterwork'
          : item.heirloomTier === 'heirloom'
            ? 'Heirloom'
            : 'Storied';
    const holderId = item.custody.location === 'equipped' ? item.custody.holderId : item.makerId;
    const holderNote =
      item.custody.location === 'equipped' ? ` · Wielded by ${item.custody.holderName}` : '';
    const markNote = item.makersMark ? ` · "${item.makersMark}"` : '';
    const target = resolveTarget(state, map, holderId);
    out.push({
      id: `world-heirloom-${item.id}`,
      category: 'world',
      badge: 'Heirloom',
      headline: sanitizeLiveDramaText(`Living Heirloom · ${item.name} (${tierLabel})`, 92),
      detail: sanitizeLiveDramaText(`Forged by ${item.makerName}${markNote}${holderNote}`, 130),
      tone: 'good',
      day: clampDay(item.craftedDay, state.day),
      simTime: dayToSimTime(state, item.craftedDay, 16),
      ...target,
      source: 'heirloom',
    });
  }

  // 3. Physical Frontier Inn Guests walking on the map + Lodging Ledger & Kenshi Histfig Shifts (READ-ONLY)
  const geo = (state as StateWithOptionalSubsystems).geopoliticsLegacy17;
  const ledgerGuestsById = new Map<string, LodgingGuest>();
  if (geo?.lodgingGuests?.length) {
    for (const g of geo.lodgingGuests) {
      if (g?.id) ledgerGuestsById.set(g.id, g);
    }
  }

  const physicalInnPawns = (state.pawns ?? [])
    .filter((p) => p.id.startsWith('inn_') && p.faction === 'visitor' && !p.dead && isAtCamp(p))
    .slice(0, 3);
  const livePhysicalGuestIds = new Set<string>();
  for (let i = 0; i < physicalInnPawns.length; i++) {
    const pawn = physicalInnPawns[i];
    const guestId = pawn.id.slice(4);
    livePhysicalGuestIds.add(guestId);
    const matchedGuest = ledgerGuestsById.get(guestId);
    const safeName = sanitizeLiveDramaText(pawn.name || matchedGuest?.name || 'Traveller', 28) || 'Traveller';
    const rawActivity = pawn.job?.label && pawn.job.label !== 'Idle' ? pawn.job.label : 'Exploring the settlement';
    const detailParts: string[] = [rawActivity];
    if (matchedGuest) {
      const skillText = humanizeToken(matchedGuest.skill, SKILL_LABELS, 'Traveller');
      detailParts.push(`${skillText} Lv.${matchedGuest.skillLevel}`);
      detailParts.push(
        matchedGuest.silverPaid > 0
          ? `${matchedGuest.silverPaid}s paid`
          : `${matchedGuest.dailyBedFeeSilver}s/day lodging`
      );
    } else {
      detailParts.push('Visiting the Frontier Inn');
    }
    out.push({
      id: `world-inn-live-${pawn.id}`,
      category: 'world',
      badge: 'Inn Guest',
      headline: sanitizeLiveDramaText(`Frontier Inn · ${safeName} visiting camp`, 92),
      detail: sanitizeLiveDramaText(detailParts.join(' · '), 130),
      tone: 'good',
      day: clampDay(matchedGuest?.arrivedWorldDay ?? state.day, state.day),
      simTime: Math.max(0, state.gameTime - 0.15 - i * 0.02),
      actorId: pawn.id,
      focusX: pawn.x,
      focusY: pawn.y,
      followTarget: `place:${Number(pawn.x.toFixed(1))},${Number(pawn.y.toFixed(1))}`,
      source: 'physical_inn_guest',
    });
  }

  if (geo) {
    const guests: LodgingGuest[] = [...(geo.lodgingGuests ?? [])]
      .filter((g) => !(g.status === 'staying' && livePhysicalGuestIds.has(g.id)))
      .sort((a, b) => (b.arrivedWorldDay ?? 0) - (a.arrivedWorldDay ?? 0))
      .slice(0, 4);
    for (const guest of guests) {
      const statusText =
        guest.status === 'staying'
          ? 'checked in'
          : guest.status === 'returned_partner'
            ? 'returned as partner'
            : guest.status === 'returned_rival'
              ? 'returned as rival'
              : guest.status === 'joined_colony'
                ? 'joined the colony'
                : guest.status === 'departed_soured'
                  ? 'departed soured'
                  : 'visited camp';
      const skillText = humanizeToken(guest.skill, SKILL_LABELS, 'Traveller');
      out.push({
        id: `world-inn-${guest.id}`,
        category: 'world',
        badge: 'Frontier Inn',
        headline: sanitizeLiveDramaText(`Frontier Inn · ${guest.name} ${statusText}`, 92),
        detail: sanitizeLiveDramaText(
          `${skillText} Lv.${guest.skillLevel} · ${guest.silverPaid > 0 ? `${guest.silverPaid}s paid` : `${guest.dailyBedFeeSilver}s/day lodging`}`,
          130
        ),
        tone: guest.status === 'departed_soured' || guest.status === 'returned_rival' ? 'warn' : 'good',
        day: clampDay(guest.arrivedWorldDay, state.day),
        simTime: dayToSimTime(state, guest.arrivedWorldDay, 14),
        followTarget: null,
        source: 'frontier_inn',
      });
    }

    const flags: WorldStateFlagRecord[] = Object.values(geo.worldStateFlags ?? {})
      .filter((f) => Boolean(f && f.active))
      .sort((a, b) => (b.activatedWorldDay ?? 0) - (a.activatedWorldDay ?? 0))
      .slice(0, 4);
    const flaggedHistfigIds = new Set<string>();
    for (const flag of flags) {
      flaggedHistfigIds.add(flag.triggerHistfigId);
      out.push({
        id: `world-flag-${flag.flagId}`,
        category: 'world',
        badge: 'World Shift',
        headline: sanitizeLiveDramaText(`World State · ${flag.label}`, 92),
        detail: sanitizeLiveDramaText(
          `${flag.triggerHistfigName} (${flag.triggerStatus}) · ${flag.summary}`,
          130
        ),
        tone: flag.banditryDelta > 0 ? 'warn' : 'good',
        day: clampDay(flag.activatedWorldDay, state.day),
        simTime: dayToSimTime(state, flag.activatedWorldDay, 17),
        followTarget: null,
        source: 'histfig_world_state',
      });
    }

    const notableHistfigs: DynamicHistfig[] = (geo.histfigs ?? [])
      .filter((hf) => !flaggedHistfigIds.has(hf.id) && (hf.status !== 'alive' || (hf.deeds?.length ?? 0) > 0))
      .sort((a, b) => (b.lastSimulatedWorldDay ?? 0) - (a.lastSimulatedWorldDay ?? 0))
      .slice(0, 2);
    for (const hf of notableHistfigs) {
      const latestDeed = hf.deeds?.length ? ` · ${hf.deeds[hf.deeds.length - 1]}` : '';
      const statusSuffix =
        hf.status === 'alive' || hf.status === 'dead' ? '' : ` (${humanizeToken(hf.status)})`;
      out.push({
        id: `world-histfig-${hf.id}-${hf.status}`,
        category: 'world',
        badge: 'Frontier Figure',
        headline: sanitizeLiveDramaText(`Frontier Figure · ${hf.name}${statusSuffix}`, 92),
        detail: sanitizeLiveDramaText(`${hf.title}${latestDeed}`, 130),
        tone: hf.status === 'allied' ? 'good' : hf.status === 'dead' || hf.status === 'imprisoned' ? 'warn' : 'info',
        day: clampDay(hf.lastSimulatedWorldDay, state.day),
        simTime: dayToSimTime(state, hf.lastSimulatedWorldDay, 15),
        followTarget: null,
        source: 'histfig',
      });
    }
  }

  // 4. Wave 54 Urgent Living-World Priority Events (Crusade Ultimatum, Town Festival, Daughter Raid Distress, Exoplanet Arrival)
  const wave54Priority = buildWave54DramaRibbonPriorityBadge(state);
  for (let i = 0; i < wave54Priority.badges.length; i++) {
    const badge = wave54Priority.badges[i];
    if (badge.kind === 'storyteller_surprise') continue;
    out.push({
      id: `world-w54-${badge.id}`,
      category: 'world',
      badge: badge.badgeLabel,
      headline: sanitizeLiveDramaText(badge.pillLabel, 92),
      detail: sanitizeLiveDramaText(badge.detail, 130),
      tone: badge.tone,
      day: badge.day,
      simTime:
        badge.day === state.day
          ? state.gameTime + 0.4 - i * 0.02
          : dayToSimTime(state, badge.day, 17.2 - i * 0.05),
      followTarget: null,
      source: `wave54_${badge.kind}`,
    });
  }
}

/**
 * Pure, read-only aggregator of real grounded simulation events across AI Mind,
 * Drama & Bonds, and Civilization & World. Strictly newest-first, bounded to 18 items,
 * with zero API keys and zero PII.
 */
export function buildLiveDramaEntries(state: GameState): LiveDramaEntry[] {
  const raw: LiveDramaEntry[] = [];
  const map = pawnNameMap(state);

  collectAiMindEntries(state, map, raw);
  collectDramaEntries(state, map, raw);
  collectWorldCivEntries(state, map, raw);

  // Deduplicate by (category, normalized headline), preserving the newest entry
  const deduped = new Map<string, LiveDramaEntry>();
  for (const entry of raw) {
    if (!entry.headline.trim()) continue;
    const key = `${entry.category}::${entry.headline.toLowerCase()}`;
    const existing = deduped.get(key);
    if (!existing || entry.simTime > existing.simTime) {
      deduped.set(key, entry);
    }
  }

  return Array.from(deduped.values())
    .sort((a, b) => {
      if (b.simTime !== a.simTime) return b.simTime - a.simTime;
      if (b.day !== a.day) return b.day - a.day;
      if (TONE_RANK[b.tone] !== TONE_RANK[a.tone]) return TONE_RANK[b.tone] - TONE_RANK[a.tone];
      return a.id.localeCompare(b.id);
    })
    .slice(0, MAX_LIVE_DRAMA_ENTRIES);
}

export function filterLiveDramaEntries(
  entries: readonly LiveDramaEntry[],
  filter: LiveDramaFilter
): LiveDramaEntry[] {
  if (filter === 'all') return [...entries];
  return entries.filter((entry) => entry.category === filter);
}

export function buildLiveDramaSummary(state: GameState): LiveDramaSummary {
  const entries = buildLiveDramaEntries(state);
  let ai = 0;
  let drama = 0;
  let world = 0;
  for (const e of entries) {
    if (e.category === 'ai') ai += 1;
    else if (e.category === 'drama') drama += 1;
    else world += 1;
  }
  return {
    entries,
    latest: entries[0] ?? null,
    counts: { all: entries.length, ai, drama, world },
    autopilotActive: handsFreeActive(state) || Boolean(state.autopilot?.enabled),
  };
}

function decodeStorytellerPassive(state: GameState): DynamicStorytellerState | null {
  const opt = state as StateWithOptionalSubsystems;
  const raw = opt.livingExpansion?.storyteller ?? opt.wave47Storyteller;
  if (!raw) return null;
  try {
    if (typeof raw === 'string') {
      return deserializeDynamicStoryteller(raw);
    }
    if (typeof raw === 'object' && !Array.isArray(raw)) {
      const obj = raw as Record<string, unknown>;
      // Compact wrapper { v: 1, d: number, p: Record<string, unknown> | string }
      if ('p' in obj && obj.p) {
        const inner = typeof obj.p === 'string' ? obj.p : JSON.stringify(obj.p);
        return deserializeDynamicStoryteller(inner);
      }
      // Already a full DynamicStorytellerState object
      if (typeof obj.persona === 'string' && Array.isArray(obj.chronicle)) {
        return obj as unknown as DynamicStorytellerState;
      }
      // Compact payload object directly
      if (typeof obj.v === 'number' && typeof obj.d === 'number' && 'c' in obj) {
        return deserializeDynamicStoryteller(JSON.stringify(obj));
      }
    }
  } catch {
    return null;
  }
  return null;
}

function readColonyResourcesPassive(state: GameState): StorytellerResourcePool {
  const meal = Math.max(0, Math.floor(state.resources?.meal ?? 0));
  const rawFood = Math.max(0, Math.floor(state.resources?.raw_food ?? 0));
  return {
    silver: Math.max(0, Math.floor(state.resources?.silver ?? 0)),
    food: meal + rawFood,
    wood: Math.max(0, Math.floor(state.resources?.wood ?? 0)),
    steel: Math.max(0, Math.floor(state.resources?.steel ?? 0)),
    stone: Math.max(0, Math.floor(state.resources?.stone ?? 0)),
    medicine: Math.max(0, Math.floor(state.resources?.medicine ?? 0)),
    components: Math.max(0, Math.floor(state.resources?.component ?? 0)),
  };
}

function formatStorytellerChoiceCostLabel(cost: StorytellerResourceMap): string {
  const parts: string[] = [];
  for (const key of STORYTELLER_RESOURCE_KEYS) {
    const qty = Math.max(0, Math.trunc(cost[key] ?? 0));
    if (qty > 0) {
      parts.push(`${qty} ${STORYTELLER_RESOURCE_LABELS[key]}`);
    }
  }
  return parts.length > 0 ? parts.join(' · ') : 'No Supply Cost';
}

/**
 * Pure zero-mutation view model for Wave 47 Live Dynamic Storyteller Surprise Events
 * inside LiveDramaRibbon. Reads passively from `state.livingExpansion?.storyteller`
 * (or `wave47Storyteller`) using pure helpers directly from `dynamicStoryteller.ts`.
 */
export function buildWave47StorytellerRibbonViewModel(
  state: GameState
): Wave47StorytellerRibbonViewModel {
  const autopilotActive = handsFreeActive(state) || Boolean(state.autopilot?.enabled);
  const st = decodeStorytellerPassive(state);

  if (!st) {
    return {
      available: false,
      mode: 'none',
      autopilotActive,
      personaLabel: STORYTELLER_PERSONA_LABELS.cassandra,
      colonyTension: 18,
      eventsResolved: 0,
      activeRumorsCount: 0,
      activeRumorFactions: [],
      pendingEvent: null,
      latestResolved: null,
      tickerHeadline: null,
      tickerDetail: null,
    };
  }

  const personaLabel = STORYTELLER_PERSONA_LABELS[st.persona] ?? STORYTELLER_PERSONA_LABELS.cassandra;
  const mods = getStorytellerActiveModifiers(st);
  const activeRumorFactions = mods.alienCrashRumorFactions
    .map((f) => sanitizeLiveDramaText(f.replace(/_/g, ' '), 32))
    .filter(Boolean);

  const lastEntry = st.chronicle.length > 0 ? st.chronicle[st.chronicle.length - 1] : null;
  const latestResolved = lastEntry
    ? {
        day: clampDay(lastEntry.day, state.day),
        title: sanitizeLiveDramaText(lastEntry.title.replace(/_/g, ' '), 64),
        summary: sanitizeLiveDramaText(lastEntry.summary.replace(/_/g, ' '), 130),
        headline: sanitizeLiveDramaText(
          `Surprise Event · ${lastEntry.title.replace(/_/g, ' ')}`,
          92
        ),
      }
    : null;

  // In manual mode, surface an active pending Surprise Event with 1-tap choice chips.
  // In Autopilot mode, never surface a nagging choice popup banner.
  if (st.activeEvent && !autopilotActive) {
    const ev = st.activeEvent;
    const resources = readColonyResourcesPassive(state);
    const choices: Wave47StorytellerChoiceChipView[] = getActiveEventChoices(st).map((choice) => {
      const shortfalls = checkResourceShortfall(resources, choice.cost);
      const shortfallText =
        shortfalls.length > 0
          ? `Need ${shortfalls.map((sf) => `${sf.required - sf.available} ${sf.label}`).join(', ')}`
          : null;
      return {
        id: choice.id,
        label: sanitizeLiveDramaText(choice.label.replace(/_/g, ' '), 56),
        description: sanitizeLiveDramaText(choice.description.replace(/_/g, ' '), 112),
        costLabel: formatStorytellerChoiceCostLabel(choice.cost),
        affordable: shortfalls.length === 0,
        shortfallText,
        moraleDelta: choice.moraleDelta,
        tensionDelta: choice.tensionDelta,
        diplomacyDelta: choice.diplomacyDelta,
      };
    });

    const cleanTitle = sanitizeLiveDramaText(ev.title.replace(/_/g, ' '), 64);
    const cleanSummary = sanitizeLiveDramaText(ev.summary.replace(/_/g, ' '), 140);
    return {
      available: true,
      mode: 'pending_banner',
      autopilotActive,
      personaLabel,
      colonyTension: st.colonyTension,
      eventsResolved: st.eventsResolved,
      activeRumorsCount: activeRumorFactions.length,
      activeRumorFactions,
      pendingEvent: {
        eventId: ev.eventId,
        title: cleanTitle,
        summary: cleanSummary,
        severity: ev.severity,
        triggeredDay: clampDay(ev.triggeredDay, state.day),
        expiresOnDay: clampDay(ev.expiresOnDay, state.day + 2),
        subjectName: sanitizeLiveDramaText(ev.subjectName.replace(/_/g, ' '), 32),
        factionName: sanitizeLiveDramaText(ev.factionName.replace(/_/g, ' '), 32),
        choices,
      },
      latestResolved,
      tickerHeadline: sanitizeLiveDramaText(`Surprise Event · ${cleanTitle}`, 92),
      tickerDetail: cleanSummary,
    };
  }

  if (latestResolved) {
    return {
      available: true,
      mode: 'resolved_headline',
      autopilotActive,
      personaLabel,
      colonyTension: st.colonyTension,
      eventsResolved: st.eventsResolved,
      activeRumorsCount: activeRumorFactions.length,
      activeRumorFactions,
      pendingEvent: null,
      latestResolved,
      tickerHeadline: latestResolved.headline,
      tickerDetail: latestResolved.summary,
    };
  }

  return {
    available: false,
    mode: 'none',
    autopilotActive,
    personaLabel,
    colonyTension: st.colonyTension,
    eventsResolved: st.eventsResolved,
    activeRumorsCount: activeRumorFactions.length,
    activeRumorFactions,
    pendingEvent: null,
    latestResolved: null,
    tickerHeadline: null,
    tickerDetail: null,
  };
}

/**
 * Paid zero-freebie UI action helper for manual 1-tap Surprise Event resolution
 * directly inside LiveDramaRibbon without importing runtime bridge modules.
 */
export function executeWave47StorytellerChoiceAction(
  state: GameState,
  choiceId: string
): StorytellerResolutionResult {
  const st = decodeStorytellerPassive(state);
  if (!st || !st.activeEvent) {
    return {
      ok: false,
      reason: 'There is no active surprise event awaiting a decision.',
      shortfall: [],
      moraleDelta: 0,
      tensionDelta: 0,
      diplomacyDelta: 0,
      matriarchStandingDelta: 0,
    };
  }

  const activeBefore = { ...st.activeEvent };
  const poolBefore = readColonyResourcesPassive(state);
  const poolAfter: StorytellerResourcePool = { ...poolBefore };
  const res = resolveStorytellerEvent(st, choiceId, poolAfter);
  if (!res.ok) {
    return res;
  }

  // Apply exact real resource deltas (zero freebies)
  const applyDelta = (key: keyof GameState['resources'], delta: number) => {
    if (delta === 0) return;
    const cur = Number(state.resources[key] ?? 0);
    (state.resources as Record<string, number>)[key] = Math.max(0, Math.floor(cur + delta));
  };
  applyDelta('silver', Math.trunc(poolAfter.silver - poolBefore.silver));
  applyDelta('wood', Math.trunc(poolAfter.wood - poolBefore.wood));
  applyDelta('steel', Math.trunc(poolAfter.steel - poolBefore.steel));
  applyDelta('stone', Math.trunc(poolAfter.stone - poolBefore.stone));
  applyDelta('medicine', Math.trunc(poolAfter.medicine - poolBefore.medicine));
  applyDelta('component', Math.trunc(poolAfter.components - poolBefore.components));

  const foodDelta = Math.trunc(poolAfter.food - poolBefore.food);
  if (foodDelta < 0) {
    let rem = -foodDelta;
    const mealAvail = Math.max(0, Math.floor(state.resources.meal ?? 0));
    const mealSpend = Math.min(mealAvail, rem);
    state.resources.meal = Math.max(0, (state.resources.meal ?? 0) - mealSpend);
    rem -= mealSpend;
    if (rem > 0) {
      const rawAvail = Math.max(0, Math.floor(state.resources.raw_food ?? 0));
      state.resources.raw_food = Math.max(0, (state.resources.raw_food ?? 0) - Math.min(rawAvail, rem));
    }
  } else if (foodDelta > 0) {
    state.resources.meal = Math.max(0, Math.floor((state.resources.meal ?? 0) + foodDelta));
  }

  if (res.moraleDelta !== 0) {
    const moodShift = Math.max(-12, Math.min(12, Math.round(res.moraleDelta)));
    for (const pawn of state.pawns ?? []) {
      if (pawn.faction === 'colony' && !pawn.dead) {
        pawn.mood = Math.max(10, Math.min(100, Math.round((pawn.mood ?? 70) + moodShift)));
      }
    }
  }
  if (res.diplomacyDelta !== 0 && Array.isArray(state.factions) && state.factions.length > 0) {
    const targetName = activeBefore.factionName.toLowerCase();
    const matched =
      state.factions.find((f) => f.name.toLowerCase() === targetName) ?? state.factions[0];
    if (matched) {
      const dipShift = Math.max(-18, Math.min(18, Math.round(res.diplomacyDelta)));
      matched.goodwill = Math.max(-100, Math.min(100, Math.round((matched.goodwill ?? 0) + dipShift)));
    }
  }

  const opt = state as StateWithOptionalSubsystems;
  if (res.matriarchStandingDelta !== 0 && opt.livingExpansion?.ideoligion?.matriarch) {
    const cur = opt.livingExpansion.ideoligion.matriarch.standing ?? 10;
    opt.livingExpansion.ideoligion.matriarch.standing = Math.max(
      -100,
      Math.min(100, Math.round(cur + res.matriarchStandingDelta))
    );
  }

  const compactPayload = {
    v: 1,
    d: Math.max(1, Math.floor(state.day ?? st.day ?? 4)),
    p: JSON.parse(serializeDynamicStoryteller(st)) as Record<string, unknown>,
  };
  if (!opt.livingExpansion || typeof opt.livingExpansion !== 'object') {
    opt.livingExpansion = { version: 1, lastExpansionDay: Math.max(1, Math.floor(state.day ?? 4)) };
  }
  opt.livingExpansion.storyteller = compactPayload;
  opt.wave47Storyteller = compactPayload;

  return res;
}

// ============================================================================
// Wave 54 Track 2 — Urgent Live World Priority Badge Pill (Pure Zero-Mutation)
// ============================================================================

function decodeRivalGeopoliticsPassive(state: GameState | null | undefined): RivalGeopoliticsState | null {
  if (!state || typeof state !== 'object') return null;
  const opt = state as StateWithOptionalSubsystems;
  const raw = opt.livingExpansion?.rivalGeopolitics;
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
    if (Array.isArray(obj.empires) || Array.isArray(obj.activeUltimatums) || Array.isArray(obj.activeRaidAlerts)) {
      return obj as unknown as RivalGeopoliticsState;
    }
    return null;
  } catch {
    return null;
  }
}

function decodeTownMemoirsPassive(state: GameState | null | undefined): LivingTownMemoirsState | null {
  if (!state || typeof state !== 'object') return null;
  const opt = state as StateWithOptionalSubsystems;
  const raw = opt.livingExpansion?.townMemoirs;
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

function decodeOffworldPassive(state: GameState | null | undefined): OffworldMigrationState | null {
  if (!state || typeof state !== 'object') return null;
  const opt = state as StateWithOptionalSubsystems;
  const raw = opt.livingExpansion?.offworld ?? opt.wave50Offworld;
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

/**
 * Pure zero-mutation Wave 54 priority badge builder for LiveDramaRibbon.
 * Surfaces urgent live world events in clean 1-line mobile-safe pills:
 *   1. Crusade Ultimatum countdown / active Crusade Raid
 *   2. Daughter Colony Raid Distress
 *   3. Dynamic Storyteller surprise event
 *   4. Active Town Festival celebration banner
 *   5. Exoplanet World #N arrival
 * Strictly 100% English, zero raw snake_case leaks, zero mutations.
 */
export function buildWave54DramaRibbonPriorityBadge(
  state: GameState | null | undefined
): Wave54DramaPriorityBadgeResult {
  if (!state || typeof state !== 'object') {
    return {
      active: false,
      primary: null,
      badges: [],
      urgentCount: 0,
      hasCrusadeUltimatum: false,
      hasActiveFestival: false,
      hasDaughterRaidDistress: false,
      hasExoplanetArrival: false,
      hasStorytellerSurprise: false,
    };
  }

  const safeDay = clampDay(state.day, 1);
  const badges: Wave54DramaPriorityPillView[] = [];
  let hasCrusadeUltimatum = false;
  let hasActiveFestival = false;
  let hasDaughterRaidDistress = false;
  let hasExoplanetArrival = false;
  let hasStorytellerSurprise = false;

  // 1. Crusade Ultimatum countdown / Active Crusade Raid Alert (Priority 100)
  const rivalGeo = decodeRivalGeopoliticsPassive(state);
  if (rivalGeo) {
    const activeUlts = Array.isArray(rivalGeo.activeUltimatums)
      ? rivalGeo.activeUltimatums.slice().sort((a, b) => (a.deadlineDay ?? 9999) - (b.deadlineDay ?? 9999))
      : [];
    if (activeUlts.length > 0) {
      const ult = activeUlts[0];
      hasCrusadeUltimatum = true;
      const empireName = sanitizeLiveDramaText(ult.empireName || ult.empireId || 'Rival Empire', 36);
      const deadlineDay = clampDay(ult.deadlineDay, safeDay);
      const daysLeft = Math.max(0, deadlineDay - safeDay);
      const countdown = daysLeft === 0 ? 'Due Today' : daysLeft === 1 ? '1d left' : `${daysLeft}d left`;
      badges.push({
        id: `crusade-${ult.id || ult.empireId || deadlineDay}`,
        kind: 'crusade_ultimatum',
        tone: 'danger',
        urgency: 100,
        badgeLabel: 'Crusade',
        pillLabel: sanitizeLiveDramaText(`Crusade Ultimatum · ${empireName} (${countdown})`, 88),
        shortPillLabel: sanitizeLiveDramaText(`Crusade · ${empireName} (${countdown})`, 52),
        detail: sanitizeLiveDramaText(
          `${empireName} ultimatum expires Day ${deadlineDay} — convene Peace Summit, pay tribute, or prepare bastion defenses.`,
          130
        ),
        day: clampDay(ult.issuedDay, safeDay),
        countdownDays: daysLeft,
      });
    } else if (Array.isArray(rivalGeo.activeRaidAlerts) && rivalGeo.activeRaidAlerts.length > 0) {
      const alert = rivalGeo.activeRaidAlerts[0];
      hasCrusadeUltimatum = true;
      const empireName = sanitizeLiveDramaText(alert.empireName || alert.empireId || 'Rival Empire', 36);
      badges.push({
        id: `crusade-raid-${alert.id || alert.empireId || safeDay}`,
        kind: 'crusade_ultimatum',
        tone: 'danger',
        urgency: 98,
        badgeLabel: 'Crusade',
        pillLabel: sanitizeLiveDramaText(`Crusade Raid Alert · ${empireName} marching`, 88),
        shortPillLabel: sanitizeLiveDramaText(`Crusade Raid · ${empireName}`, 52),
        detail: sanitizeLiveDramaText(
          `${empireName} crusade force advancing — full garrison defense required.`,
          130
        ),
        day: clampDay(alert.triggeredDay, safeDay),
        countdownDays: 0,
      });
    }
  }

  // 2. Daughter Colony Raid Distress (Priority 90)
  const offworld = decodeOffworldPassive(state);
  if (offworld && Array.isArray(offworld.daughterColonies)) {
    const raided = offworld.daughterColonies
      .filter((c) => Boolean(c && (c.status === 'under_raid' || c.activeRaid)))
      .sort(
        (a, b) =>
          (a.activeRaid?.deadlineDay ?? 9999) - (b.activeRaid?.deadlineDay ?? 9999)
      );
    if (raided.length > 0) {
      const col = raided[0];
      hasDaughterRaidDistress = true;
      const colName = sanitizeLiveDramaText(col.name || 'Daughter Colony', 32);
      const raider = sanitizeLiveDramaText(col.activeRaid?.raiderFaction || 'Frontier Raiders', 32);
      const deadlineDay = clampDay(col.activeRaid?.deadlineDay, safeDay);
      const daysLeft = Math.max(0, deadlineDay - safeDay);
      const countdown = daysLeft === 0 ? 'Urgent' : daysLeft === 1 ? '1d left' : `${daysLeft}d left`;
      badges.push({
        id: `daughter-raid-${col.id || colName}`,
        kind: 'daughter_raid_distress',
        tone: 'danger',
        urgency: 90,
        badgeLabel: 'Distress',
        pillLabel: sanitizeLiveDramaText(`Daughter Raid Distress · ${colName} (${countdown})`, 88),
        shortPillLabel: sanitizeLiveDramaText(`Colony Distress · ${colName} (${countdown})`, 52),
        detail: sanitizeLiveDramaText(
          `${colName} under attack by ${raider} — dispatch reinforcement supplies before Day ${deadlineDay}.`,
          130
        ),
        day: clampDay(col.activeRaid?.startedDay, safeDay),
        countdownDays: daysLeft,
      });
    }
  }

  // 3. Dynamic Storyteller Surprise Event (Priority 80)
  const storyteller = decodeStorytellerPassive(state);
  const autopilotActive = handsFreeActive(state) || Boolean(state.autopilot?.enabled);
  if (storyteller?.activeEvent && !autopilotActive) {
    const ev = storyteller.activeEvent;
    hasStorytellerSurprise = true;
    const cleanTitle = sanitizeLiveDramaText(ev.title, 48) || 'Colony Turn';
    const expiresOnDay = clampDay(ev.expiresOnDay, safeDay + 2);
    const daysLeft = Math.max(0, expiresOnDay - safeDay);
    badges.push({
      id: `storyteller-${ev.eventId || cleanTitle}`,
      kind: 'storyteller_surprise',
      tone: ev.severity === 'high' ? 'danger' : 'warn',
      urgency: 80,
      badgeLabel: 'Surprise',
      pillLabel: sanitizeLiveDramaText(`Surprise Event · ${cleanTitle}`, 88),
      shortPillLabel: sanitizeLiveDramaText(`Surprise · ${cleanTitle}`, 52),
      detail: sanitizeLiveDramaText(ev.summary, 130) || 'A live frontier decision awaits.',
      day: clampDay(ev.triggeredDay, safeDay),
      countdownDays: daysLeft,
    });
  }

  // 4. Active Town Festival Celebration Banner (Priority 70)
  const townMemoirs = decodeTownMemoirsPassive(state);
  if (townMemoirs?.activeFestival) {
    const fest = townMemoirs.activeFestival;
    const endsOnDay = clampDay(fest.endsOnDay, safeDay);
    if (safeDay <= endsOnDay || fest.startedDay === safeDay) {
      hasActiveFestival = true;
      const festName = sanitizeLiveDramaText(fest.name || fest.id || 'Town Festival', 42);
      const moraleBoost = Math.max(0, Math.round(fest.moraleBoost ?? 0));
      const daysLeft = Math.max(0, endsOnDay - safeDay);
      badges.push({
        id: `festival-${fest.id || festName}-${fest.startedDay ?? safeDay}`,
        kind: 'town_festival',
        tone: 'good',
        urgency: 70,
        badgeLabel: 'Festival',
        pillLabel: sanitizeLiveDramaText(
          moraleBoost > 0
            ? `Town Festival · ${festName} (+${moraleBoost} Mood)`
            : `Town Festival · ${festName} Live`,
          88
        ),
        shortPillLabel: sanitizeLiveDramaText(`Festival · ${festName}`, 52),
        detail: sanitizeLiveDramaText(
          fest.spectacleBanner ||
            `${fest.attendeeCount ?? 0} colonists celebrating ${festName} across the town square.`,
          130
        ),
        day: clampDay(fest.startedDay, safeDay),
        countdownDays: daysLeft,
      });
    }
  }

  // 5. Exoplanet World #N Arrival (Priority 60)
  const opt = state as StateWithOptionalSubsystems;
  const activeExo = opt.livingExpansion?.activeExoplanet as Record<string, unknown> | null | undefined;
  const exoWorldNum =
    activeExo && typeof activeExo === 'object' && !Array.isArray(activeExo) && typeof activeExo.worldNumber === 'number' && Number.isFinite(activeExo.worldNumber)
      ? Math.floor(activeExo.worldNumber)
      : offworld && typeof offworld.worldNumber === 'number' && offworld.worldNumber >= 2
        ? Math.floor(offworld.worldNumber)
        : 0;

  if (exoWorldNum >= 2) {
    hasExoplanetArrival = true;
    const rawPlanetName =
      activeExo && typeof activeExo.name === 'string' && activeExo.name.trim()
        ? activeExo.name
        : activeExo && typeof activeExo.id === 'string' && activeExo.id.trim()
          ? activeExo.id
          : offworld?.currentPlanetName || offworld?.currentExoplanetId || 'New Exoplanet';
    const planetName = sanitizeLiveDramaText(rawPlanetName, 36) || 'New Exoplanet';
    const dynastyName =
      activeExo && typeof activeExo.dynastyName === 'string' && activeExo.dynastyName.trim()
        ? sanitizeLiveDramaText(activeExo.dynastyName, 32)
        : '';
    badges.push({
      id: `exoplanet-world-${exoWorldNum}`,
      kind: 'exoplanet_arrival',
      tone: 'info',
      urgency: 60,
      badgeLabel: `World #${exoWorldNum}`,
      pillLabel: sanitizeLiveDramaText(`Exoplanet World #${exoWorldNum} · ${planetName}`, 88),
      shortPillLabel: sanitizeLiveDramaText(`World #${exoWorldNum} · ${planetName}`, 52),
      detail: sanitizeLiveDramaText(
        `Touchdown on ${planetName} (World #${exoWorldNum})${dynastyName ? ` · ${dynastyName}` : ''}.`,
        130
      ),
      day: safeDay,
      countdownDays: null,
      worldNumber: exoWorldNum,
    });
  }

  badges.sort((a, b) => b.urgency - a.urgency || a.id.localeCompare(b.id));

  return {
    active: badges.length > 0,
    primary: badges[0] ?? null,
    badges,
    urgentCount: badges.length,
    hasCrusadeUltimatum,
    hasActiveFestival,
    hasDaughterRaidDistress,
    hasExoplanetArrival,
    hasStorytellerSurprise,
  };
}

function priorityPillToneClasses(tone: LiveDramaTone): { pill: string; chip: string } {
  if (tone === 'danger') {
    return {
      pill: 'bg-[#311719]/95 border-[#E56358]/75 text-[#FFE5E2] hover:border-[#FF9187]',
      chip: 'bg-[#E56358]/25 border-[#E56358]/65 text-[#FFB4AC]',
    };
  }
  if (tone === 'warn') {
    return {
      pill: 'bg-[#2B1F14]/95 border-[#E8AD55]/70 text-[#FCE8CA] hover:border-[#FFD28A]',
      chip: 'bg-[#E8AD55]/25 border-[#E8AD55]/60 text-[#FFD28A]',
    };
  }
  if (tone === 'good') {
    return {
      pill: 'bg-[#142A22]/95 border-[#71BD88]/70 text-[#E5F7EC] hover:border-[#9CE3B2]',
      chip: 'bg-[#71BD88]/25 border-[#71BD88]/60 text-[#9CE3B2]',
    };
  }
  return {
    pill: 'bg-[#132531]/95 border-[#65B5CE]/70 text-[#E5F4F8] hover:border-[#98DBEC]',
    chip: 'bg-[#65B5CE]/25 border-[#65B5CE]/60 text-[#98DBEC]',
  };
}

function PriorityBadgeIcon({ kind, size = 12 }: { kind: Wave54DramaPriorityKind; size?: number }) {
  if (kind === 'crusade_ultimatum') return <Shield size={size} className="shrink-0" aria-hidden />;
  if (kind === 'daughter_raid_distress') return <AlertTriangle size={size} className="shrink-0" aria-hidden />;
  if (kind === 'town_festival') return <Sparkles size={size} className="shrink-0" aria-hidden />;
  if (kind === 'exoplanet_arrival') return <Rocket size={size} className="shrink-0" aria-hidden />;
  return <Flame size={size} className="shrink-0" aria-hidden />;
}

function categoryMeta(category: LiveDramaCategory): {
  shortLabel: 'AI' | 'Drama' | 'World';
  pillClass: string;
  badgeClass: string;
} {
  if (category === 'ai') {
    return {
      shortLabel: 'AI',
      pillClass: 'bg-[#12232B]/94 border-[#65B5CE]/55 text-[#E5F4F8]',
      badgeClass: 'bg-[#65B5CE]/20 border-[#65B5CE]/50 text-[#98DBEC]',
    };
  }
  if (category === 'drama') {
    return {
      shortLabel: 'Drama',
      pillClass: 'bg-[#291C1B]/94 border-[#E8AD55]/55 text-[#FCE8CA]',
      badgeClass: 'bg-[#E8AD55]/20 border-[#E8AD55]/50 text-[#FFD28A]',
    };
  }
  return {
    shortLabel: 'World',
    pillClass: 'bg-[#152622]/94 border-[#71BD88]/50 text-[#E5F7EC]',
    badgeClass: 'bg-[#71BD88]/20 border-[#71BD88]/50 text-[#9CE3B2]',
  };
}

function CategoryIcon({ category, size = 13 }: { category: LiveDramaCategory; size?: number }) {
  if (category === 'ai') return <Bot size={size} className="shrink-0" aria-hidden />;
  if (category === 'drama') return <Flame size={size} className="shrink-0" aria-hidden />;
  return <Globe size={size} className="shrink-0" aria-hidden />;
}

export interface LiveDramaRibbonProps {
  state: GameState;
  drawerOpen: boolean;
  onDrawerOpenChange: (open: boolean) => void;
  showPill?: boolean;
  compact?: boolean;
  isLandscape?: boolean;
  avoidMinimap?: boolean;
  onFocusEntry?: (entry: LiveDramaEntry) => void;
  onOpenCouncil?: () => void;
  onOpenSociety?: () => void;
  onResolveStorytellerChoice?: (choiceId: string) => void;
}

export const LiveDramaRibbon: React.FC<LiveDramaRibbonProps> = ({
  state,
  drawerOpen,
  onDrawerOpenChange,
  showPill = true,
  compact = false,
  isLandscape = false,
  avoidMinimap = !isLandscape,
  onFocusEntry,
  onOpenCouncil,
  onOpenSociety,
  onResolveStorytellerChoice,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [filter, setFilter] = useState<LiveDramaFilter>('all');
  const [storytellerTick, setStorytellerTick] = useState(0);

  const optState = state as StateWithOptionalSubsystems;
  const storytellerRef = optState.livingExpansion?.storyteller ?? optState.wave47Storyteller;
  const rivalGeoRef = optState.livingExpansion?.rivalGeopolitics;
  const townMemoirsRef = optState.livingExpansion?.townMemoirs;
  const offworldRef = optState.livingExpansion?.offworld ?? optState.wave50Offworld;
  const activeExoRef = optState.livingExpansion?.activeExoplanet;
  const refreshBucket = Math.floor(state.gameTime / 2);

  const summary = useMemo(
    () => buildLiveDramaSummary(state),
    [
      state,
      state.day,
      refreshBucket,
      state.pawns.length,
      state.living?.serial,
      state.eventHistory?.length,
      state.campNews?.serial,
      state.tacticalMedicine17?.mortalChoices?.length,
      storytellerRef,
      rivalGeoRef,
      townMemoirsRef,
      offworldRef,
      activeExoRef,
      storytellerTick,
    ]
  );

  const storytellerVm = useMemo(
    () => buildWave47StorytellerRibbonViewModel(state),
    [
      state,
      state.day,
      state.resources?.silver,
      state.resources?.meal,
      state.resources?.raw_food,
      state.resources?.wood,
      state.resources?.steel,
      state.resources?.stone,
      state.resources?.medicine,
      state.resources?.component,
      storytellerRef,
      storytellerTick,
    ]
  );

  const priorityBadge = useMemo(
    () => buildWave54DramaRibbonPriorityBadge(state),
    [
      state,
      state.day,
      storytellerRef,
      rivalGeoRef,
      townMemoirsRef,
      offworldRef,
      activeExoRef,
      storytellerTick,
    ]
  );

  const filteredEntries = useMemo(
    () => filterLiveDramaEntries(summary.entries, filter),
    [summary.entries, filter]
  );

  const latest = summary.latest;
  const shouldRenderPill =
    showPill &&
    (Boolean(latest) || summary.autopilotActive || storytellerVm.available || priorityBadge.active);

  if (!shouldRenderPill && !drawerOpen) return null;

  const pillCategory: LiveDramaCategory =
    latest?.category ??
    (storytellerVm.available ? 'drama' : priorityBadge.active ? 'world' : 'ai');
  const meta = categoryMeta(pillCategory);
  const pillHeadline = sanitizeDramaDisplayText(
    latest
      ? latest.headline
      : storytellerVm.tickerHeadline ||
          priorityBadge.primary?.pillLabel ||
          'Autopilot Mind · Observing colony priorities'
  );

  const handleStorytellerChoiceClick = (choiceId: string) => {
    if (onResolveStorytellerChoice) {
      onResolveStorytellerChoice(choiceId);
    } else {
      executeWave47StorytellerChoiceAction(state, choiceId);
    }
    setStorytellerTick((n) => n + 1);
  };

  const portraitMinimapSafe = !isLandscape && avoidMinimap;
  const landscapeRibbonStyle: React.CSSProperties | undefined = isLandscape
    ? {
        position: 'fixed',
        right: 'max(8px, env(safe-area-inset-right, 0px))',
        bottom: 'calc(max(6px, env(safe-area-inset-bottom, 0px)) + 68px)',
        zIndex: 28,
        alignSelf: 'flex-end',
        marginLeft: 'auto',
        marginRight: 'calc(max(2px, var(--rf-feedback, 0px)) + 54px)',
        maxWidth: 'min(328px, calc(100vw - 320px))',
        maxHeight: '44px',
      }
    : undefined;
  const landscapePriorityPillStyle: React.CSSProperties | undefined = isLandscape
    ? {
        position: 'fixed',
        right: 'max(8px, env(safe-area-inset-right, 0px))',
        bottom: 'calc(max(6px, env(safe-area-inset-bottom, 0px)) + 118px)',
        zIndex: 29,
        alignSelf: 'flex-end',
        marginLeft: 'auto',
        marginRight: 'calc(max(2px, var(--rf-feedback, 0px)) + 54px)',
        maxWidth: 'min(328px, calc(100vw - 320px))',
        maxHeight: '44px',
      }
    : undefined;
  const landscapeStorytellerBannerStyle: React.CSSProperties | undefined = isLandscape
    ? {
        position: 'fixed',
        right: 'max(8px, env(safe-area-inset-right, 0px))',
        bottom: 'calc(max(6px, env(safe-area-inset-bottom, 0px)) + 118px)',
        zIndex: 29,
        marginRight: 'calc(max(2px, var(--rf-feedback, 0px)) + 54px)',
        maxWidth: 'min(328px, calc(100vw - 320px))',
        maxHeight:
          'min(204px, calc(100dvh - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px) - 178px))',
      }
    : undefined;
  const landscapeDrawerStyle: React.CSSProperties | undefined = isLandscape
    ? {
        top: 'auto',
        bottom: 'calc(max(6px, env(safe-area-inset-bottom, 0px)) + 68px)',
        maxHeight:
          'min(260px, calc(100dvh - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px) - 272px))',
      }
    : undefined;

  const renderStandalonePriorityPill = () => {
    const primary = priorityBadge.primary;
    if (!priorityBadge.active || !primary || storytellerVm.mode === 'pending_banner') return null;
    const toneStyles = priorityPillToneClasses(primary.tone);
    const labelText = compact || isLandscape ? primary.shortPillLabel : primary.pillLabel;
    return (
      <div
        data-testid="wave54-drama-priority-pill-wrap"
        data-landscape-clearance={isLandscape ? 'right-lane' : undefined}
        data-portrait-clearance={portraitMinimapSafe ? 'minimap-safe' : undefined}
        style={landscapePriorityPillStyle}
        className={`pointer-events-auto flex items-center ${
          isLandscape
            ? 'justify-end w-[min(328px,calc(100vw-320px))]'
            : portraitMinimapSafe
              ? 'self-start mb-1.5 w-[min(384px,calc(100vw-138px))] max-w-[calc(100vw-138px)]'
              : 'mb-1.5 w-[min(100%,384px)]'
        }`}
      >
        <button
          type="button"
          data-testid="wave54-drama-priority-pill"
          data-priority-kind={primary.kind}
          disabled={false}
          onClick={() => onDrawerOpenChange(true)}
          aria-label={`Urgent world alert: ${primary.pillLabel}`}
          className={`min-h-[44px] max-h-[44px] w-full rounded-full border px-2.5 flex items-center gap-1.5 text-left shadow-lg transition disabled:text-slate-400 ${toneStyles.pill}`}
        >
          <span
            className={`shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[10px] font-extrabold uppercase tracking-wide ${toneStyles.chip}`}
          >
            <PriorityBadgeIcon kind={primary.kind} size={10} />
            <span>{primary.badgeLabel}</span>
          </span>
          <span className="min-w-0 flex-1 truncate text-xs font-bold">{labelText}</span>
          {priorityBadge.urgentCount > 1 && (
            <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-black/30 text-[10px] font-bold rf-nums">
              +{priorityBadge.urgentCount - 1}
            </span>
          )}
        </button>
      </div>
    );
  };

  const renderPendingStorytellerBanner = (inDrawer: boolean) => {
    const ev = storytellerVm.pendingEvent;
    if (storytellerVm.mode !== 'pending_banner' || !ev) return null;
    const toneClass =
      ev.severity === 'high'
        ? 'border-[#E56358]/65 bg-[#2A1818]/95'
        : 'border-[#E8AD55]/65 bg-[#261D14]/95';
    const inlinePriority = !inDrawer ? priorityBadge.primary : null;
    const inlineTone = inlinePriority ? priorityPillToneClasses(inlinePriority.tone) : null;
    return (
      <section
        aria-label={`Surprise Event: ${ev.title}`}
        data-testid="wave47-storyteller-banner"
        data-landscape-clearance={!inDrawer && isLandscape ? 'right-lane' : undefined}
        data-portrait-clearance={!inDrawer && portraitMinimapSafe ? 'minimap-safe' : undefined}
        style={!inDrawer ? landscapeStorytellerBannerStyle : undefined}
        className={`pointer-events-auto rounded-2xl border p-2.5 shadow-xl ${toneClass} ${
          inDrawer
            ? 'w-full'
            : isLandscape
              ? 'w-[min(328px,calc(100vw-320px))] overflow-y-auto overscroll-contain'
              : portraitMinimapSafe
                ? 'self-start mb-1.5 w-[min(384px,calc(100vw-138px))] max-w-[calc(100vw-138px)]'
                : 'mb-1.5 w-[min(100%,384px)]'
        }`}
      >
        {inlinePriority && inlineTone && (
          <button
            type="button"
            data-testid="wave54-drama-priority-pill"
            data-priority-kind={inlinePriority.kind}
            disabled={false}
            onClick={() => onDrawerOpenChange(true)}
            aria-label={`Urgent world alert: ${inlinePriority.pillLabel}`}
            className={`min-h-[44px] w-full mb-1.5 rounded-xl border px-2 flex items-center gap-1.5 text-left transition disabled:text-slate-400 ${inlineTone.pill}`}
          >
            <span
              className={`shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[10px] font-extrabold uppercase tracking-wide ${inlineTone.chip}`}
            >
              <PriorityBadgeIcon kind={inlinePriority.kind} size={10} />
              <span>{inlinePriority.badgeLabel}</span>
            </span>
            <span className="min-w-0 flex-1 truncate text-[11px] font-bold">
              {compact || isLandscape ? inlinePriority.shortPillLabel : inlinePriority.pillLabel}
            </span>
          </button>
        )}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 mb-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border border-[#E8AD55]/55 bg-[#E8AD55]/20 text-[10px] font-extrabold uppercase tracking-wide text-[#FFD28A]">
              <Flame size={10} aria-hidden />
              <span>Surprise Event</span>
            </span>
            <h3 className="text-xs font-bold text-[#FCE8CA] leading-snug break-words">
              {ev.title}
            </h3>
          </div>
          <span className="text-[10px] text-[#D8C5A8] rf-nums shrink-0">
            Day {ev.triggeredDay} · {storytellerVm.personaLabel}
          </span>
        </div>
        <p className="text-[11px] text-[#E9DAC1] leading-snug mb-2 break-words">
          {ev.summary}
        </p>
        <div className="flex flex-col gap-1.5">
          {ev.choices.map((choice) => {
            const slug = choice.id.replace(/_/g, '-');
            return (
              <button
                key={choice.id}
                type="button"
                data-testid={`wave47-storyteller-choice-${slug}`}
                disabled={!choice.affordable}
                onClick={() => handleStorytellerChoiceClick(choice.id)}
                className="min-h-[44px] w-full rounded-xl border px-2.5 py-1.5 text-left transition flex flex-col justify-center gap-0.5 bg-[#1B252B]/90 border-[#E8AD55]/45 text-[#F6EFE2] hover:border-[#FFD28A] disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-700/80 disabled:cursor-not-allowed"
              >
                <span className="flex items-center justify-between gap-2 w-full">
                  <span className="text-xs font-bold leading-snug break-words">
                    {choice.label}
                  </span>
                  <span className="text-[10px] font-semibold shrink-0 opacity-90 rf-nums">
                    {choice.costLabel}
                  </span>
                </span>
                <span className="text-[10px] opacity-85 leading-snug break-words">
                  {choice.shortfallText ? choice.shortfallText : choice.description}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    );
  };

  return (
    <>
      {shouldRenderPill && !drawerOpen && !collapsed && renderPendingStorytellerBanner(false)}
      {shouldRenderPill && !drawerOpen && !collapsed && renderStandalonePriorityPill()}

      {shouldRenderPill && !drawerOpen && (
        <div
          data-testid="live-drama-ribbon"
          data-landscape-clearance={isLandscape ? 'right-lane' : undefined}
          data-portrait-clearance={portraitMinimapSafe ? 'minimap-safe' : undefined}
          style={landscapeRibbonStyle}
          className={`rf-live-drama-ribbon pointer-events-auto flex items-center ${
            isLandscape
              ? 'justify-end'
              : portraitMinimapSafe
                ? 'self-start justify-start max-w-[calc(100vw-138px)]'
                : 'justify-center'
          } ${
            isLandscape
              ? 'w-[min(344px,calc(100vw-240px))]'
              : portraitMinimapSafe
                ? compact
                  ? 'w-[min(280px,calc(100vw-138px))]'
                  : 'w-[min(384px,calc(100vw-138px))]'
                : compact
                  ? 'w-[min(100%,304px)]'
                  : 'w-[min(100%,384px)]'
          }`}
        >
          {collapsed ? (
            <button
              type="button"
              data-testid="live-drama-restore-btn"
              onClick={() => setCollapsed(false)}
              aria-label="Show Live AI Mind and Colony Drama Ribbon"
              className="min-h-[44px] min-w-[44px] px-3 rounded-full bg-[#132026]/92 border border-[#65B5CE]/45 text-[#DCECF0] text-xs font-bold shadow-lg flex items-center gap-1.5 hover:border-[#E8AD55]/70 transition"
            >
              <Sparkles size={14} className="text-[#E8AD55] shrink-0" aria-hidden />
              <span>Live Feed</span>
              {summary.counts.all > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-white/10 text-[10px] rf-nums">
                  {summary.counts.all}
                </span>
              )}
            </button>
          ) : (
            <div
              className={`w-full min-h-[44px] max-h-[48px] rounded-full border shadow-lg flex items-center gap-1 pl-1.5 pr-1 transition ${meta.pillClass}`}
            >
              <button
                type="button"
                data-testid="live-drama-pill"
                aria-expanded={drawerOpen}
                aria-label={`Open Colony Drama and AI Mind Drawer: ${pillHeadline}`}
                onClick={() => onDrawerOpenChange(true)}
                className="min-h-[44px] flex-1 min-w-0 flex items-center gap-1.5 px-1.5 text-left"
              >
                <span
                  className={`shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[10px] font-extrabold uppercase tracking-wide ${meta.badgeClass}`}
                >
                  <CategoryIcon category={pillCategory} size={11} />
                  <span>{meta.shortLabel}</span>
                </span>
                <span className="min-w-0 flex-1 truncate text-xs font-semibold">
                  {pillHeadline}
                </span>
                <ChevronUp size={15} className="shrink-0 opacity-80" aria-hidden />
              </button>
              <button
                type="button"
                data-testid="live-drama-collapse-btn"
                onClick={() => setCollapsed(true)}
                aria-label="Collapse Live Drama Ribbon"
                title="Collapse ribbon"
                className="min-h-[44px] min-w-[44px] shrink-0 rounded-full flex items-center justify-center text-[#AEC0C1] hover:text-white hover:bg-white/10 transition"
              >
                <X size={15} aria-hidden />
              </button>
            </div>
          )}
        </div>
      )}

      {drawerOpen && (
        <aside
          role="region"
          aria-label="Colony Drama and AI Mind Drawer"
          data-testid="live-drama-drawer"
          data-landscape-clearance={isLandscape ? 'portrait-safe' : undefined}
          style={landscapeDrawerStyle}
          className={`rf-live-drama-drawer pointer-events-auto fixed z-[38] flex flex-col rim-panel rounded-2xl border border-[#65B5CE]/50 shadow-2xl overflow-hidden ${
            isLandscape
              ? 'right-[calc(max(10px,env(safe-area-inset-right,0px),var(--rf-feedback))+54px)] top-[calc(max(6px,env(safe-area-inset-top,0px))+54px)] bottom-[calc(max(6px,env(safe-area-inset-bottom,0px))+68px)] w-[min(344px,calc(100vw-234px-env(safe-area-inset-left,0px)-max(env(safe-area-inset-right,0px),var(--rf-feedback))))] max-h-[calc(100dvh-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px)-130px)]'
              : 'inset-x-2 bottom-[calc(env(safe-area-inset-bottom,0px)+8px)] mx-auto max-w-[430px] max-h-[62dvh]'
          }`}
        >
          {/* Drawer Header */}
          <div className={`shrink-0 px-3 ${isLandscape ? 'py-0.5' : 'py-2'} bg-[#162329] border-b border-white/10 flex items-center justify-between gap-2`}>
            <div className="min-w-0 flex items-center gap-2">
              <Sparkles size={16} className="text-[#E8AD55] shrink-0" aria-hidden />
              <div className="min-w-0">
                <h2 className="rim-display text-sm font-bold text-[#F1EDE2] truncate leading-tight">
                  Colony Drama &amp; AI Mind
                </h2>
                <div className="flex items-center gap-1.5 text-[10px] text-[#AEC0C1]">
                  {summary.autopilotActive ? (
                    <span className="inline-flex items-center gap-1 text-[#9CE3B2] font-semibold">
                      <Radio size={10} aria-hidden />
                      Autopilot Live
                    </span>
                  ) : (
                    <span>Live Feed</span>
                  )}
                  <span>·</span>
                  <span className="rf-nums">Day {state.day}</span>
                </div>
              </div>
            </div>
            <button
              type="button"
              data-testid="live-drama-close-btn"
              onClick={() => onDrawerOpenChange(false)}
              aria-label="Close Colony Drama and AI Mind Drawer"
              className="min-h-[44px] min-w-[44px] rounded-xl bg-[#26363B] text-[#DCECF0] hover:bg-[#31454B] flex items-center justify-center shrink-0 transition"
            >
              <ChevronDown size={18} aria-hidden />
            </button>
          </div>

          <div className={isLandscape ? 'flex-1 min-h-0 overflow-y-auto overscroll-contain flex flex-col' : 'contents'}>
            {/* 4 Category Filter Pills (compact px-2 / text-[11px] / gap-1 so all 4 fit inside 344px drawer) */}
            <div
              data-testid="live-drama-filters"
              className={`shrink-0 px-2 ${isLandscape ? 'py-1' : 'py-2'} bg-[#111B20]/90 border-b border-white/10 flex items-center gap-1 overflow-x-auto no-scrollbar`}
            >
              {LIVE_DRAMA_FILTERS.map((tab) => {
                const count = summary.counts[tab.id];
                const active = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    data-testid={`live-drama-filter-${tab.id}`}
                    aria-pressed={active}
                    aria-label={`${tab.label} (${count})`}
                    title={tab.label}
                    onClick={() => setFilter(tab.id)}
                    className={`shrink-0 whitespace-nowrap min-h-[44px] px-2 rounded-full border text-[11px] font-bold flex items-center gap-1 transition ${
                      active
                        ? 'bg-[#E8AD55]/20 border-[#E8AD55] text-[#FFD28A]'
                        : 'bg-[#1B2A31] border-white/10 text-[#AEC0C1] hover:text-[#F1EDE2]'
                    }`}
                  >
                    <span>{tab.shortLabel}</span>
                    <span className="shrink-0 px-1 py-0.5 rounded-full bg-black/25 text-[10px] leading-none rf-nums">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Scrollable Live Feed */}
            <div className={isLandscape ? 'p-2 space-y-1.5' : 'flex-1 min-h-0 overflow-y-auto overscroll-contain p-2.5 space-y-1.5'}>
              {priorityBadge.active && (
                <div
                  data-testid="wave54-drama-priority-strip"
                  className="space-y-1.5 min-w-0"
                >
                  {priorityBadge.badges.map((badge) => {
                    const toneStyles = priorityPillToneClasses(badge.tone);
                    return (
                      <div
                        key={badge.id}
                        data-testid={`wave54-drama-priority-card-${badge.kind.replace(/_/g, '-')}`}
                        className={`rounded-xl border px-2.5 py-2 space-y-0.5 min-w-0 [overflow-wrap:anywhere] ${toneStyles.pill}`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                          <span
                            className={`inline-flex items-center gap-1 self-start px-1.5 py-0.5 rounded-full border text-[10px] font-extrabold uppercase tracking-wide ${toneStyles.chip}`}
                          >
                            <PriorityBadgeIcon kind={badge.kind} size={10} />
                            <span>{badge.badgeLabel}</span>
                          </span>
                          <span className="text-[10px] opacity-85 rf-nums shrink-0">
                            Day {badge.day}
                          </span>
                        </div>
                        <div className="text-xs font-bold leading-snug break-words min-w-0">
                          {badge.pillLabel}
                        </div>
                        <div className="text-[11px] opacity-90 leading-snug break-words min-w-0">
                          {badge.detail}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              {renderPendingStorytellerBanner(true)}
              {storytellerVm.mode === 'resolved_headline' && storytellerVm.latestResolved && (
                <div
                  data-testid="wave47-storyteller-resolved"
                  className="rounded-xl border border-[#E8AD55]/40 bg-[#231C15]/85 px-2.5 py-2"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 mb-0.5">
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-[#FFD28A]">
                      <Sparkles size={10} aria-hidden />
                      <span>Latest Surprise Event</span>
                    </span>
                    <span className="text-[10px] text-[#AEC0C1] rf-nums">
                      Day {storytellerVm.latestResolved.day}
                    </span>
                  </div>
                  <div className="text-xs font-bold text-[#FCE8CA] leading-snug break-words">
                    {storytellerVm.latestResolved.title}
                  </div>
                  <div className="text-[11px] text-[#D7C7B2] leading-snug mt-0.5 break-words">
                    {storytellerVm.latestResolved.summary}
                  </div>
                </div>
              )}
              {filteredEntries.length === 0 ? (
                <div
                  data-testid="live-drama-empty"
                  className="rounded-xl bg-[#11191C]/75 border border-white/10 p-4 text-center text-xs text-[#AEC0C1] leading-relaxed"
                >
                  No events recorded in this channel yet. As the AI Council, colonists, and frontier world act, live moments appear here.
                </div>
              ) : (
                filteredEntries.map((entry) => {
                  const entryMeta = categoryMeta(entry.category);
                  const canFocus = Boolean(onFocusEntry && (entry.followTarget || entry.focusX !== undefined));
                  const displayBadge = sanitizeDramaDisplayText(entry.badge) || entryMeta.shortLabel;
                  const displayHeadline = sanitizeDramaDisplayText(entry.headline);
                  const displayDetail = sanitizeDramaDisplayText(entry.detail);
                  const safeBadge =
                    displayBadge === 'Last pay' && /\bsuccession\b/i.test(displayHeadline)
                      ? 'Leadership'
                      : displayBadge;
                  const safeDetail =
                    displayDetail ||
                    (safeBadge.toLowerCase() === 'debate'
                      ? 'Colonists weighed shifting camp priorities together.'
                      : '');
                  const cardBody = (
                    <>
                      <div className="flex items-center justify-between gap-2 mb-0.5">
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wide ${entryMeta.badgeClass}`}
                        >
                          <CategoryIcon category={entry.category} size={10} />
                          <span>{safeBadge}</span>
                        </span>
                        <span className="inline-flex items-center gap-1 text-[10px] text-[#AEC0C1] rf-nums shrink-0">
                          <span>Day {entry.day}</span>
                          {canFocus && <Crosshair size={12} className="text-[#E8AD55]" aria-hidden />}
                        </span>
                      </div>
                      <div className="text-xs font-bold text-[#F1EDE2] leading-snug">
                        {displayHeadline}
                      </div>
                      {safeDetail && (
                        <div className="text-[11px] text-[#B7C7C9] leading-snug line-clamp-2 mt-0.5">
                          {safeDetail}
                        </div>
                      )}
                    </>
                  );

                  const toneBorder =
                    entry.tone === 'danger'
                      ? 'border-[#E56358]/55 bg-[#2A1818]/80'
                      : entry.tone === 'warn'
                        ? 'border-[#F1A543]/45 bg-[#251E15]/80'
                        : entry.tone === 'good'
                          ? 'border-[#71BD88]/35 bg-[#152420]/80'
                          : 'border-white/10 bg-[#152127]/85';

                  if (canFocus) {
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        data-testid="live-drama-entry"
                        onClick={() => onFocusEntry?.(entry)}
                        className={`w-full min-h-[44px] rounded-xl border px-2.5 py-2 text-left hover:border-[#E8AD55]/70 transition ${toneBorder}`}
                      >
                        {cardBody}
                      </button>
                    );
                  }

                  return (
                    <div
                      key={entry.id}
                      data-testid="live-drama-entry"
                      className={`w-full rounded-xl border px-2.5 py-2 text-left ${toneBorder}`}
                    >
                      {cardBody}
                    </div>
                  );
                })
              )}
            </div>

            {/* One-Tap Quick Jumps: AI Council & Society */}
            <div className={`shrink-0 px-2.5 ${isLandscape ? 'py-1' : 'py-2'} bg-[#162329] border-t border-white/10 flex items-center gap-2`}>
              {onOpenCouncil && (
                <button
                  type="button"
                  data-testid="live-drama-jump-council"
                  onClick={onOpenCouncil}
                  className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#1F343D] border border-[#65B5CE]/50 text-[#DCECF0] hover:border-[#E8AD55] text-xs font-bold flex items-center justify-center gap-1.5 transition"
                >
                  <Bot size={15} className="text-[#98DBEC] shrink-0" aria-hidden />
                  <span>AI Council</span>
                </button>
              )}
              {onOpenSociety && (
                <button
                  type="button"
                  data-testid="live-drama-jump-society"
                  onClick={onOpenSociety}
                  className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#2B2219] border border-[#E8AD55]/50 text-[#FCE8CA] hover:border-[#FFD28A] text-xs font-bold flex items-center justify-center gap-1.5 transition"
                >
                  <HeartHandshake size={15} className="text-[#E8AD55] shrink-0" aria-hidden />
                  <span>Society</span>
                </button>
              )}
              {!onOpenCouncil && !onOpenSociety && (
                <div className="flex-1 text-center text-[11px] text-[#AEC0C1] flex items-center justify-center gap-1.5">
                  <Users size={13} aria-hidden />
                  <span>Live simulation feed</span>
                </div>
              )}
            </div>
          </div>
        </aside>
      )}
    </>
  );
};
