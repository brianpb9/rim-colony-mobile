import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  Download,
  EyeOff,
  Flag,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Skull,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { HAIR_COLORS, SHIRT_COLORS, SKIN_TONES } from '../game/constants';
import type {
  BiomeType,
  ColonyMemorial,
  EventHistoryEntry,
  GameState,
  Pawn,
  PawnMemory,
  SeasonType,
} from '../game/types';
import { CharacterPortraitSVG } from './CharacterPortraitSVG';

export interface StoryCardModalProps {
  state: GameState;
  onClose: () => void;
}

interface StoryMoment {
  id: string;
  source: 'chronicle' | 'memory' | 'memorial';
  day: number;
  hour: number;
  title: string;
  detail: string;
  place?: string;
  eventId?: string;
  severity: 'info' | 'good' | 'warn' | 'danger';
  actorIds: string[];
  actorNames: string[];
  tags: string[];
  significance: number;
}

const BIOME_LABELS: Record<BiomeType, string> = {
  temperate: 'Temperate Basin',
  desert: 'Arid Frontier',
  tundra: 'Frozen Steppe',
};

const SEASON_LABELS: Record<SeasonType, string> = {
  spring: 'Spring',
  summer: 'Summer',
  autumn: 'Autumn',
  winter: 'Winter',
};

const MEMORY_TITLES: Record<PawnMemory['kind'], string> = {
  saved_life: 'Life Saved',
  owed_life: 'Life Debt Forged',
  reciprocity: 'Favor Repaid',
  river_light: 'The River Lantern',
  raid_survived: 'Colony Defense',
  grief: 'Mourning & Loss',
  witnessed_death: 'Witnessed Loss',
  wedding: 'Colony Wedding',
  romance: 'New Bond',
  fought_together: 'Battle Bond',
  masterwork: 'Masterwork Crafted',
  expedition: 'Frontier Expedition',
  mentored: 'Mentorship',
  betrayal: 'Breach of Trust',
  feast: 'Hearth Feast',
  recruited: 'New Settler',
  broken_promise: 'Broken Promise',
  kept_promise: 'Promise Kept',
  insult: 'Camp Dispute',
  social_fight: 'Camp Brawl',
  chat: 'Hearth Chat',
};

const MEMORY_SIGNIFICANCE: Partial<Record<PawnMemory['kind'], number>> = {
  saved_life: 32,
  owed_life: 30,
  reciprocity: 30,
  river_light: 28,
  raid_survived: 26,
  grief: 25,
  witnessed_death: 24,
  wedding: 24,
  kept_promise: 22,
  broken_promise: 22,
  betrayal: 20,
  fought_together: 18,
  masterwork: 17,
  expedition: 17,
  recruited: 16,
  feast: 15,
  romance: 15,
  social_fight: 12,
  mentored: 10,
};

function hashSeed(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (h * 31 + input.charCodeAt(i)) >>> 0;
  }
  return h;
}

function resolveMemorialPawn(state: GameState, memorial: ColonyMemorial): Pawn {
  const existing = state.pawns.find(
    (p) => p.id === memorial.id || (p.dead && p.name === memorial.name)
  );
  if (existing) return existing;

  const h = hashSeed(`${memorial.id}_${memorial.name}`);
  return {
    id: memorial.id,
    name: memorial.name,
    faction: 'colony',
    x: 0,
    y: 0,
    hp: 0,
    maxHp: 100,
    bleeding: 0,
    downed: true,
    dead: true,
    buried: true,
    backstory: memorial.backstory,
    age: 26 + (h % 18),
    skinColor: SKIN_TONES[h % SKIN_TONES.length],
    hairColor: HAIR_COLORS[(h >> 3) % HAIR_COLORS.length],
    shirtColor: SHIRT_COLORS[(h >> 6) % SHIRT_COLORS.length],
    food: 0,
    rest: 0,
    mood: 50,
    targetMood: 50,
    thoughts: [],
    mentalBreakUntil: 0,
    trait: memorial.trait,
    traitDesc: '',
    skills: {
      shooting: 0,
      melee: 0,
      construction: 0,
      mining: 0,
      growing: 0,
      cooking: 0,
      medical: 0,
      intellectual: 0,
    },
    roles: {
      builder: false,
      miner: false,
      grower: false,
      cook: false,
      doctor: false,
      hauler: false,
      researcher: false,
    },
    weapon: 'fists',
    hasArmor: false,
    drafted: false,
    attackCooldown: 0,
    inCover: false,
    path: [],
    job: { type: 'idle', label: 'Fallen' },
    facing: 1,
    bobPhase: 0,
  };
}

function extractTagsFromText(text: string, memoryKind?: PawnMemory['kind']): string[] {
  const lower = text.toLowerCase();
  const tags = new Set<string>();

  if (memoryKind) {
    tags.add(memoryKind);
  }
  if (/\b(rescu|saved|pulled.*safety|carried.*bed)\b/.test(lower) || memoryKind === 'saved_life') {
    tags.add('rescue');
  }
  if (/\b(recover|tended|healed|stabiliz|medkit|owed life|life debt)\b/.test(lower) || memoryKind === 'owed_life') {
    tags.add('recovery');
  }
  if (/\b(repaid|reciproc|favor|in return|promise kept|kept promise)\b/.test(lower) || memoryKind === 'reciprocity' || memoryKind === 'kept_promise') {
    tags.add('reciprocity');
  }
  if (/\b(raid|raider|attack|siege|breach|ambush|defend|defense|battle|skirmish)\b/.test(lower) || memoryKind === 'raid_survived' || memoryKind === 'fought_together') {
    tags.add('raid');
  }
  if (/\b(fallen|memorial|died|grave|buried|loss|grief|mourn|passed away)\b/.test(lower) || memoryKind === 'grief' || memoryKind === 'witnessed_death') {
    tags.add('memorial');
  }
  if (/\b(mayor|elected|succession|leadership|council|rebuilt|reinforce)\b/.test(lower)) {
    tags.add('succession');
  }
  if (/\b(first light|lantern|lamp|signal|blink|beacon|wrench|touchdown|camp)\b/.test(lower)) {
    tags.add('first_light');
  }
  if (/\b(stranger|scout|trail|traveler|joined camp|welcomed)\b/.test(lower)) {
    tags.add('stranger');
  }
  if (/\b(river|upriver|medic|waterfront|crossroads)\b/.test(lower) || memoryKind === 'river_light') {
    tags.add('river');
  }
  if (/\b(wedding|married|feast|celebrat)\b/.test(lower) || memoryKind === 'wedding' || memoryKind === 'feast') {
    tags.add('celebration');
  }
  if (/\b(expedition|caravan|ruin|bunker|shrine|world)\b/.test(lower) || memoryKind === 'expedition') {
    tags.add('expedition');
  }

  return Array.from(tags);
}

function findMentionedActors(
  text: string,
  allPawns: Pawn[],
  explicitIds?: string[]
): { actorIds: string[]; actorNames: string[] } {
  const idSet = new Set<string>(explicitIds ?? []);
  const nameSet = new Set<string>();

  for (const id of idSet) {
    const p = allPawns.find((x) => x.id === id);
    if (p) nameSet.add(p.name);
  }

  for (const p of allPawns) {
    if (p.faction !== 'colony' && p.faction !== 'pet') continue;
    if (!p.name || p.name.length < 2) continue;
    const escaped = p.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`\\b${escaped}\\b`, 'i');
    if (re.test(text)) {
      idSet.add(p.id);
      nameSet.add(p.name);
    }
  }

  return {
    actorIds: Array.from(idSet),
    actorNames: Array.from(nameSet),
  };
}

/**
 * Extracts strictly REAL moments from simulation eventHistory, pawn memories, and memorials.
 * Never fabricates text or motivations.
 */
function extractRealStoryMoments(state: GameState): StoryMoment[] {
  const moments: StoryMoment[] = [];
  const seenKeys = new Set<string>();
  const seenEventIds = new Set<string>();

  const colonyPawns = state.pawns.filter((p) => p.faction === 'colony' || p.faction === 'pet');

  // 1. Real Chronicle entries (state.eventHistory)
  const history: EventHistoryEntry[] = state.eventHistory ?? [];
  for (const entry of history) {
    const title = entry.title?.trim();
    const detail = entry.detail?.trim();
    if (!title && !detail) continue;

    const combined = `${title} ${detail}`;
    const normKey = `chron_${entry.day}_${title.toLowerCase()}_${detail.slice(0, 48).toLowerCase()}`;
    if (seenKeys.has(normKey)) continue;
    seenKeys.add(normKey);
    if (entry.id) seenEventIds.add(entry.id);

    const { actorIds, actorNames } = findMentionedActors(combined, colonyPawns, entry.actorIds);
    const tags = extractTagsFromText(combined);

    let sig = 14;
    if (entry.severity === 'danger') sig += 10;
    else if (entry.severity === 'good') sig += 8;
    else if (entry.severity === 'warn') sig += 5;
    if (tags.includes('rescue') || tags.includes('reciprocity') || tags.includes('memorial')) sig += 8;
    if (tags.includes('raid') || tags.includes('river') || tags.includes('first_light')) sig += 6;
    if (actorIds.length > 0) sig += 4;

    moments.push({
      id: `eh_${entry.id}`,
      source: 'chronicle',
      day: entry.day,
      hour: entry.hour,
      title: title || 'Colony Chronicle',
      detail: detail || title,
      eventId: entry.id,
      severity: entry.severity,
      actorIds,
      actorNames,
      tags,
      significance: sig,
    });
  }

  // 2. Real Pawn Memories (deduplicated across shared eventId or identical summary/day)
  const memoryGroupByEventId = new Map<string, StoryMoment>();
  for (const pawn of state.pawns) {
    if (pawn.faction !== 'colony') continue;
    for (const mem of pawn.memories ?? []) {
      if (mem.kind === 'chat' || mem.kind === 'insult') continue;
      const summary = mem.summary?.trim();
      if (!summary) continue;

      if (mem.eventId && seenEventIds.has(mem.eventId)) {
        // Attach pawn actor link to existing chronicle moment if matching eventId
        const existing = moments.find((m) => m.eventId === mem.eventId);
        if (existing) {
          if (!existing.actorIds.includes(pawn.id)) existing.actorIds.push(pawn.id);
          if (!existing.actorNames.includes(pawn.name)) existing.actorNames.push(pawn.name);
          if (mem.place && !existing.place) existing.place = mem.place;
        }
        continue;
      }

      if (mem.eventId && memoryGroupByEventId.has(mem.eventId)) {
        const grouped = memoryGroupByEventId.get(mem.eventId)!;
        if (!grouped.actorIds.includes(pawn.id)) grouped.actorIds.push(pawn.id);
        if (!grouped.actorNames.includes(pawn.name)) grouped.actorNames.push(pawn.name);
        if (mem.otherId && !grouped.actorIds.includes(mem.otherId)) grouped.actorIds.push(mem.otherId);
        if (mem.otherName && !grouped.actorNames.includes(mem.otherName)) grouped.actorNames.push(mem.otherName);
        continue;
      }

      const normKey = `mem_${mem.day}_${mem.kind}_${summary.slice(0, 48).toLowerCase()}`;
      if (seenKeys.has(normKey)) continue;
      seenKeys.add(normKey);

      const actorIds = [pawn.id];
      const actorNames = [pawn.name];
      if (mem.otherId && !actorIds.includes(mem.otherId)) actorIds.push(mem.otherId);
      if (mem.otherName && !actorNames.includes(mem.otherName)) actorNames.push(mem.otherName);

      const kindTitle = MEMORY_TITLES[mem.kind] ?? 'Colony Memory';
      const title =
        mem.otherName && (mem.kind === 'saved_life' || mem.kind === 'reciprocity' || mem.kind === 'owed_life' || mem.kind === 'wedding')
          ? `${kindTitle}: ${pawn.name} & ${mem.otherName}`
          : `${kindTitle} (${pawn.name})`;

      const tags = extractTagsFromText(`${kindTitle} ${summary}`, mem.kind);
      const severity: StoryMoment['severity'] =
        mem.kind === 'grief' || mem.kind === 'witnessed_death' || mem.kind === 'betrayal' || mem.kind === 'broken_promise'
          ? 'danger'
          : mem.moodDelta > 0
            ? 'good'
            : mem.moodDelta < 0
              ? 'warn'
              : 'info';

      const moment: StoryMoment = {
        id: `mem_${pawn.id}_${mem.id}`,
        source: 'memory',
        day: mem.day,
        hour: 12,
        title,
        detail: summary,
        place: mem.place,
        eventId: mem.eventId,
        severity,
        actorIds,
        actorNames,
        tags,
        significance: MEMORY_SIGNIFICANCE[mem.kind] ?? 12,
      };

      if (mem.eventId) {
        memoryGroupByEventId.set(mem.eventId, moment);
      }
      moments.push(moment);
    }
  }

  // 3. Real Colony Memorials (if not already represented on the same day for the same fallen colonist)
  for (const memorial of state.memorials ?? []) {
    const alreadyCovered = moments.some(
      (m) =>
        m.day === memorial.diedDay &&
        (m.actorIds.includes(memorial.id) ||
          m.actorNames.some((n) => n.toLowerCase() === memorial.name.toLowerCase())) &&
        m.tags.includes('memorial')
    );
    if (alreadyCovered) continue;

    const detail = `${memorial.name} fell on Day ${memorial.diedDay} (${memorial.causeOfDeath}). "${memorial.epitaph}"`;
    moments.push({
      id: `memorial_${memorial.id}`,
      source: 'memorial',
      day: memorial.diedDay,
      hour: 18,
      title: `Memorial: ${memorial.name}`,
      detail,
      place: state.colonyName,
      severity: 'danger',
      actorIds: [memorial.id],
      actorNames: [memorial.name],
      tags: ['memorial'],
      significance: 29,
    });
  }

  // Chronological order: earliest day/hour first
  moments.sort((a, b) => a.day - b.day || a.hour - b.hour || b.significance - a.significance);
  return moments;
}

function countSharedActors(a: StoryMoment, b: StoryMoment): number {
  let shared = 0;
  for (const id of a.actorIds) {
    if (b.actorIds.includes(id)) shared += 1;
  }
  if (shared > 0) return shared;
  const lowerB = new Set(b.actorNames.map((n) => n.toLowerCase()));
  for (const n of a.actorNames) {
    if (lowerB.has(n.toLowerCase())) shared += 1;
  }
  return shared;
}

function scoreConnectedTriple(a: StoryMoment, b: StoryMoment, c: StoryMoment): number {
  let score = a.significance + b.significance + c.significance;

  // Actor continuity across beats
  const abActors = countSharedActors(a, b);
  const bcActors = countSharedActors(b, c);
  const acActors = countSharedActors(a, c);
  if (abActors > 0) score += 14;
  if (bcActors > 0) score += 14;
  if (acActors > 0) score += 8;

  // Connected real narrative arcs (never invented — detected strictly from real event tags)
  const has = (m: StoryMoment, t: string) => m.tags.includes(t);

  // Arc 1: Rescue -> Recovery / Owed Life -> Reciprocity
  if (
    (has(a, 'rescue') || has(a, 'raid')) &&
    (has(b, 'recovery') || has(b, 'rescue') || has(b, 'owed_life')) &&
    (has(c, 'reciprocity') || has(c, 'kept_promise'))
  ) {
    score += 30;
  }
  // Arc 2: Battle / Raid -> Memorial / Loss -> Succession / Defense
  if (
    has(a, 'raid') &&
    has(b, 'memorial') &&
    (has(c, 'succession') || has(c, 'raid') || has(c, 'celebration'))
  ) {
    score += 30;
  }
  // Arc 3: First Light Lantern -> Stranger / Scout -> River Watch / Medic
  if (
    has(a, 'first_light') &&
    (has(b, 'stranger') || has(b, 'first_light')) &&
    (has(c, 'river') || has(c, 'stranger'))
  ) {
    score += 28;
  }

  // Pairwise thematic resonance
  const themes = ['rescue', 'raid', 'memorial', 'first_light', 'river', 'expedition', 'celebration'];
  for (const theme of themes) {
    if (has(a, theme) && has(b, theme)) score += 6;
    if (has(b, theme) && has(c, theme)) score += 6;
  }

  // Chronological spread reward
  if (c.day > a.day) score += 8;
  if (b.day > a.day && c.day > b.day) score += 6;

  // Avoid duplicate titles
  if (a.title.toLowerCase() === b.title.toLowerCase()) score -= 22;
  if (b.title.toLowerCase() === c.title.toLowerCase()) score -= 22;
  if (a.title.toLowerCase() === c.title.toLowerCase()) score -= 22;

  return score;
}

function buildRankedArcPresets(moments: StoryMoment[]): string[][] {
  if (moments.length === 0) return [];
  if (moments.length <= 3) {
    return [moments.map((m) => m.id)];
  }

  // Keep top 22 most significant moments in chronological order for fast scoring
  const pool = [...moments]
    .sort((a, b) => b.significance - a.significance || b.day - a.day)
    .slice(0, 22)
    .sort((a, b) => a.day - b.day || a.hour - b.hour);

  const scored: Array<{ ids: string[]; score: number }> = [];
  for (let i = 0; i < pool.length - 2; i++) {
    for (let j = i + 1; j < pool.length - 1; j++) {
      for (let k = j + 1; k < pool.length; k++) {
        scored.push({
          ids: [pool[i].id, pool[j].id, pool[k].id],
          score: scoreConnectedTriple(pool[i], pool[j], pool[k]),
        });
      }
    }
  }

  scored.sort((x, y) => y.score - x.score);

  // Pick up to 6 diverse top presets so "Cycle Arc" reveals meaningfully different triples
  const presets: string[][] = [];
  for (const cand of scored) {
    const isTooSimilar = presets.some((existing) => {
      const overlap = cand.ids.filter((id) => existing.includes(id)).length;
      return overlap >= 2;
    });
    if (!isTooSimilar) {
      presets.push(cand.ids);
      if (presets.length >= 6) break;
    }
  }

  if (presets.length === 0 && scored[0]) {
    presets.push(scored[0].ids);
  }
  return presets;
}

function selectFeaturedPawns(state: GameState, selectedMoments: StoryMoment[]): Pawn[] {
  const chosen: Pawn[] = [];
  const chosenIds = new Set<string>();

  const pushPawn = (p: Pawn | undefined | null) => {
    if (!p || chosenIds.has(p.id) || chosen.length >= 3) return;
    chosenIds.add(p.id);
    chosen.push(p);
  };

  // 1. Colonists directly referenced in the selected 3 moments (by id or name)
  for (const moment of selectedMoments) {
    for (const id of moment.actorIds) {
      const found = state.pawns.find((p) => p.id === id && p.faction === 'colony');
      if (found) {
        pushPawn(found);
      } else {
        const mem = (state.memorials ?? []).find((m) => m.id === id);
        if (mem) pushPawn(resolveMemorialPawn(state, mem));
      }
    }
    for (const name of moment.actorNames) {
      const found = state.pawns.find(
        (p) => p.faction === 'colony' && p.name.toLowerCase() === name.toLowerCase()
      );
      if (found) {
        pushPawn(found);
      } else {
        const mem = (state.memorials ?? []).find(
          (m) => m.name.toLowerCase() === name.toLowerCase()
        );
        if (mem) pushPawn(resolveMemorialPawn(state, mem));
      }
    }
  }

  // 2. Fill remaining slots (up to 3) with living colony members, prioritizing mayor & pinned
  const living = state.pawns
    .filter((p) => p.faction === 'colony' && !p.dead)
    .sort((a, b) => {
      const aScore = (a.isMayor || state.mayorId === a.id ? 4 : 0) + (a.pinned ? 2 : 0) + (a.memories?.length ?? 0) * 0.1;
      const bScore = (b.isMayor || state.mayorId === b.id ? 4 : 0) + (b.pinned ? 2 : 0) + (b.memories?.length ?? 0) * 0.1;
      return bScore - aScore;
    });
  for (const col of living) {
    if (chosen.length >= 3) break;
    pushPawn(col);
  }

  // 3. If still < 3, include fallen memorials
  for (const mem of state.memorials ?? []) {
    if (chosen.length >= 3) break;
    pushPawn(resolveMemorialPawn(state, mem));
  }

  return chosen;
}

interface PrivacyRedactor {
  colonyLabel: string;
  campLabel?: string;
  pawnLabel: (pawn: Pawn) => string;
  redactText: (text: string) => string;
}

function buildPrivacyRedactor(
  state: GameState,
  featuredPawns: Pawn[],
  hideNames: boolean
): PrivacyRedactor {
  if (!hideNames) {
    return {
      colonyLabel: state.colonyName,
      campLabel: state.firstLight?.campLabel,
      pawnLabel: (pawn: Pawn) => pawn.name,
      redactText: (text: string) => text,
    };
  }

  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const nameToAlias = new Map<string, string>();
  const idToAlias = new Map<string, string>();
  let colonistIdx = 0;

  const assignColonistAlias = (name: string, id?: string): string => {
    const key = name.trim().toLowerCase();
    if (!key) return 'Colonist';
    const existing = nameToAlias.get(key);
    if (existing) {
      if (id) idToAlias.set(id, existing);
      return existing;
    }
    const letter =
      colonistIdx < alphabet.length ? alphabet[colonistIdx] : `${colonistIdx + 1}`;
    const alias = `Colonist ${letter}`;
    colonistIdx += 1;
    nameToAlias.set(key, alias);
    if (id) idToAlias.set(id, alias);
    return alias;
  };

  // Featured pawns always claim Colonist A, B, C first
  for (const fp of featuredPawns) {
    assignColonistAlias(fp.name, fp.id);
  }

  // Remaining colony pawns & pets
  for (const p of state.pawns) {
    if (p.faction === 'colony') {
      assignColonistAlias(p.name, p.id);
    } else if (p.faction === 'pet' && p.name) {
      const key = p.name.trim().toLowerCase();
      if (!nameToAlias.has(key)) nameToAlias.set(key, 'Camp Hound');
    }
  }

  for (const m of state.memorials ?? []) {
    assignColonistAlias(m.name, m.id);
  }
  for (const ex of state.exiledNames ?? []) {
    assignColonistAlias(ex.name);
  }
  if (state.firstLight?.strangerName) {
    assignColonistAlias(state.firstLight.strangerName);
  }
  if (state.firstLight?.missingFriendName) {
    assignColonistAlias(state.firstLight.missingFriendName);
  }

  // Also replace colony name & custom camp label
  const replacements: Array<{ pattern: RegExp; replacement: string }> = [];
  const rawPairs: Array<[string, string]> = [];

  if (state.colonyName?.trim()) {
    rawPairs.push([state.colonyName.trim(), 'Outpost']);
  }
  if (state.firstLight?.campLabel?.trim()) {
    rawPairs.push([state.firstLight.campLabel.trim(), 'Outpost Camp']);
  }
  for (const [lowerName, alias] of nameToAlias.entries()) {
    rawPairs.push([lowerName, alias]);
  }

  // Longest first so multi-word or overlapping names replace cleanly
  rawPairs.sort((a, b) => b[0].length - a[0].length);
  for (const [needle, replacement] of rawPairs) {
    if (needle.length < 2) continue;
    const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    replacements.push({
      pattern: new RegExp(`\\b${escaped}\\b`, 'gi'),
      replacement,
    });
  }

  const redactText = (text: string): string => {
    let out = text;
    for (const { pattern, replacement } of replacements) {
      out = out.replace(pattern, replacement);
    }
    return out;
  };

  return {
    colonyLabel: 'Outpost',
    campLabel: state.firstLight?.campLabel ? 'Outpost Pennant' : undefined,
    pawnLabel: (pawn: Pawn) =>
      idToAlias.get(pawn.id) ??
      nameToAlias.get(pawn.name.trim().toLowerCase()) ??
      'Colonist',
    redactText,
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        if (lines.length === maxLines) {
          // Ellipsize last line
          let last = lines[maxLines - 1];
          while (last.length > 3 && ctx.measureText(`${last}…`).width > maxWidth) {
            last = last.slice(0, -1).trimEnd();
          }
          lines[maxLines - 1] = `${last}…`;
          return lines;
        }
      }
      current = word;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

function drawFallbackPortrait(
  ctx: CanvasRenderingContext2D,
  pawn: Pawn,
  x: number,
  y: number,
  size: number
) {
  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, 12);
  ctx.clip();

  ctx.fillStyle = pawn.dead ? '#1E2528' : '#26363B';
  ctx.fillRect(x, y, size, size);

  // Shoulders
  ctx.fillStyle = pawn.dead ? '#5D6B70' : pawn.shirtColor || '#5B8FB9';
  ctx.beginPath();
  ctx.ellipse(x + size / 2, y + size * 0.98, size * 0.36, size * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();

  // Head
  ctx.fillStyle = pawn.dead ? '#A5ADB0' : pawn.skinColor || '#E0B58F';
  ctx.beginPath();
  ctx.arc(x + size / 2, y + size * 0.44, size * 0.22, 0, Math.PI * 2);
  ctx.fill();

  // Hair cap
  ctx.fillStyle = pawn.dead ? '#4A5255' : pawn.hairColor || '#4A3222';
  ctx.beginPath();
  ctx.arc(x + size / 2, y + size * 0.39, size * 0.225, Math.PI, Math.PI * 2);
  ctx.fill();

  // Eyes
  ctx.fillStyle = '#1E1A17';
  ctx.beginPath();
  ctx.arc(x + size * 0.43, y + size * 0.44, Math.max(1.5, size * 0.03), 0, Math.PI * 2);
  ctx.arc(x + size * 0.57, y + size * 0.44, Math.max(1.5, size * 0.03), 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

async function svgElementToImage(svgEl: SVGSVGElement | null): Promise<HTMLImageElement | null> {
  if (!svgEl) return null;
  try {
    const clone = svgEl.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const serialized = new XMLSerializer().serializeToString(clone);
    const blob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('SVG rasterize failed'));
        image.src = url;
      });
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return null;
  }
}

export const StoryCardModal: React.FC<StoryCardModalProps> = ({ state, onClose }) => {
  const allMoments = useMemo(() => extractRealStoryMoments(state), [state]);
  const arcPresets = useMemo(() => buildRankedArcPresets(allMoments), [allMoments]);

  const [presetIndex, setPresetIndex] = useState(0);
  const [selectedIds, setSelectedIds] = useState<string[]>(() => arcPresets[0] ?? []);
  const [hideNames, setHideNames] = useState(false);
  const [exportStatus, setExportStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  const portraitContainerRef = useRef<HTMLDivElement | null>(null);

  // Sync initial selection if moments arrive or change significantly
  useEffect(() => {
    setSelectedIds((prev) => {
      const validPrev = prev.filter((id) => allMoments.some((m) => m.id === id));
      if (validPrev.length > 0) return validPrev;
      return arcPresets[0] ?? allMoments.slice(0, 3).map((m) => m.id);
    });
  }, [allMoments, arcPresets]);

  // Escape key closes modal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const selectedMoments = useMemo(() => {
    const idSet = new Set(selectedIds);
    return allMoments
      .filter((m) => idSet.has(m.id))
      .sort((a, b) => a.day - b.day || a.hour - b.hour)
      .slice(0, 3);
  }, [allMoments, selectedIds]);

  const featuredPawns = useMemo(
    () => selectFeaturedPawns(state, selectedMoments),
    [state, selectedMoments]
  );

  const privacy = useMemo(
    () => buildPrivacyRedactor(state, featuredPawns, hideNames),
    [state, featuredPawns, hideNames]
  );

  const seasonLabel = SEASON_LABELS[state.season ?? 'spring'];
  const biomeLabel = BIOME_LABELS[state.biome];
  const campBannerColor = state.firstLight?.campBannerColor || '#E8AD55';

  const handleToggleMoment = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((x) => x !== id);
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), id];
      }
      return [...prev, id];
    });
  };

  const handleCycleArc = () => {
    if (arcPresets.length === 0) return;
    const nextIdx = (presetIndex + 1) % arcPresets.length;
    setPresetIndex(nextIdx);
    setSelectedIds(arcPresets[nextIdx]);
  };

  const handleSavePng = async () => {
    if (exportStatus === 'saving') return;
    setExportStatus('saving');

    try {
      const canvas = document.createElement('canvas');
      const W = 960;
      const H = 540;
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D unavailable');

      // 1. Background slate gradient
      const bgGrad = ctx.createLinearGradient(0, 0, W, H);
      bgGrad.addColorStop(0, '#141E22');
      bgGrad.addColorStop(0.55, '#11191C');
      bgGrad.addColorStop(1, '#0D1417');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);

      // Subtle warm lantern glow top-left
      const glow = ctx.createRadialGradient(170, 90, 12, 170, 90, 340);
      glow.addColorStop(0, 'rgba(232, 173, 85, 0.14)');
      glow.addColorStop(1, 'rgba(232, 173, 85, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);

      // Subtle architectural grid lines
      ctx.strokeStyle = 'rgba(174, 192, 193, 0.045)';
      ctx.lineWidth = 1;
      for (let gx = 40; gx < W; gx += 40) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, H);
        ctx.stroke();
      }
      for (let gy = 40; gy < H; gy += 40) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(W, gy);
        ctx.stroke();
      }

      // 2. Forged brass outer frame + inner rule
      drawRoundedRect(ctx, 16, 16, W - 32, H - 32, 18);
      ctx.strokeStyle = '#E8AD55';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      drawRoundedRect(ctx, 24, 24, W - 48, H - 48, 12);
      ctx.strokeStyle = 'rgba(232, 173, 85, 0.28)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Corner brass rivets
      const rivets = [
        [34, 34],
        [W - 34, 34],
        [34, H - 34],
        [W - 34, H - 34],
      ];
      ctx.fillStyle = '#E8AD55';
      for (const [rx, ry] of rivets) {
        ctx.beginPath();
        ctx.arc(rx, ry, 3, 0, Math.PI * 2);
        ctx.fill();
      }

      // 3. Header band
      drawRoundedRect(ctx, 36, 36, W - 72, 78, 12);
      ctx.fillStyle = '#1C282D';
      ctx.fill();
      ctx.strokeStyle = 'rgba(232, 173, 85, 0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Colony Name
      ctx.fillStyle = '#E8AD55';
      ctx.font = '700 12px Inter, system-ui, sans-serif';
      ctx.fillText('FRONTIER CHRONICLE', 56, 58);

      ctx.fillStyle = '#F1EDE2';
      ctx.font = '700 28px Rajdhani, Inter, system-ui, sans-serif';
      const displayColony = privacy.colonyLabel.slice(0, 30);
      ctx.fillText(displayColony, 56, 92);

      // Optional Camp Pennant badge
      if (privacy.campLabel) {
        const nameW = ctx.measureText(displayColony).width;
        const badgeX = Math.min(540, 56 + nameW + 18);
        ctx.font = '700 13px Inter, system-ui, sans-serif';
        const labelText = privacy.campLabel.slice(0, 22);
        const badgeW = ctx.measureText(labelText).width + 32;
        drawRoundedRect(ctx, badgeX, 68, badgeW, 28, 8);
        ctx.fillStyle = '#11191C';
        ctx.fill();
        ctx.strokeStyle = campBannerColor;
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = campBannerColor;
        ctx.beginPath();
        ctx.arc(badgeX + 14, 82, 5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#F1EDE2';
        ctx.fillText(labelText, badgeX + 24, 87);
      }

      // Right-aligned Day / Season / Biome
      ctx.textAlign = 'right';
      ctx.fillStyle = '#E8AD55';
      ctx.font = '700 20px Rajdhani, Inter, system-ui, sans-serif';
      ctx.fillText(`DAY ${state.day}`, W - 56, 70);

      ctx.fillStyle = '#AEC0C1';
      ctx.font = '600 13px Inter, system-ui, sans-serif';
      ctx.fillText(`${seasonLabel} · ${biomeLabel}`, W - 56, 94);
      ctx.textAlign = 'left';

      // 4. Featured Colonists Portrait Strip (up to 3)
      const svgNodes = portraitContainerRef.current
        ? Array.from(portraitContainerRef.current.querySelectorAll('svg'))
        : [];
      const portraitImgs = await Promise.all(
        featuredPawns.map((_, idx) => svgElementToImage(svgNodes[idx] ?? null))
      );

      const stripY = 128;
      const stripH = 104;
      drawRoundedRect(ctx, 36, stripY, W - 72, stripH, 12);
      ctx.fillStyle = 'rgba(28, 40, 45, 0.82)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(174, 192, 193, 0.18)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#AEC0C1';
      ctx.font = '700 11px Inter, system-ui, sans-serif';
      ctx.fillText('FEATURED COLONISTS', 54, stripY + 22);

      if (featuredPawns.length === 0) {
        ctx.fillStyle = '#AEC0C1';
        ctx.font = '500 13px Inter, system-ui, sans-serif';
        ctx.fillText('No colonists recorded yet.', 54, stripY + 62);
      } else {
        const slotW = (W - 108) / 3;
        featuredPawns.forEach((p, idx) => {
          const sx = 54 + idx * slotW;
          const py = stripY + 32;
          const pSize = 58;

          // Portrait box
          drawRoundedRect(ctx, sx, py, pSize, pSize, 10);
          ctx.fillStyle = '#11191C';
          ctx.fill();
          const img = portraitImgs[idx];
          if (img) {
            ctx.save();
            drawRoundedRect(ctx, sx, py, pSize, pSize, 10);
            ctx.clip();
            ctx.drawImage(img, sx, py, pSize, pSize);
            ctx.restore();
          } else {
            drawFallbackPortrait(ctx, p, sx, py, pSize);
          }
          drawRoundedRect(ctx, sx, py, pSize, pSize, 10);
          ctx.strokeStyle = p.dead ? '#E56358' : '#E8AD55';
          ctx.lineWidth = 1.6;
          ctx.stroke();

          // Name & sublabel
          const pName = privacy.pawnLabel(p);
          ctx.fillStyle = '#F1EDE2';
          ctx.font = '700 16px Rajdhani, Inter, system-ui, sans-serif';
          ctx.fillText(pName.slice(0, 18), sx + pSize + 12, py + 24);

          const roleLine = p.dead
            ? 'Fallen Settler'
            : p.isMayor || state.mayorId === p.id
              ? 'Colony Mayor'
              : p.backstory || 'Frontier Settler';
          ctx.fillStyle = p.dead ? '#F08076' : '#AEC0C1';
          ctx.font = '500 12px Inter, system-ui, sans-serif';
          ctx.fillText(roleLine.slice(0, 22), sx + pSize + 12, py + 44);
        });
      }

      // 5. Three Chronological Beats (Beat 1 -> Beat 2 -> Beat 3)
      const beatsY = 248;
      const beatsH = 228;
      const beatsCount = selectedMoments.length;

      if (beatsCount === 0) {
        drawRoundedRect(ctx, 36, beatsY, W - 72, beatsH, 12);
        ctx.fillStyle = '#1C282D';
        ctx.fill();
        ctx.strokeStyle = 'rgba(232, 173, 85, 0.35)';
        ctx.stroke();
        ctx.fillStyle = '#AEC0C1';
        ctx.font = '600 16px Inter, system-ui, sans-serif';
        ctx.fillText(
          'No chronicle moments selected yet. Real events will appear here as your colony unfolds.',
          56,
          beatsY + 116
        );
      } else {
        const arrowGap = 24;
        const totalAvailW = W - 72;
        const cardW = (totalAvailW - arrowGap * (beatsCount - 1)) / beatsCount;

        selectedMoments.forEach((moment, idx) => {
          const cx = 36 + idx * (cardW + arrowGap);

          // Beat card body
          drawRoundedRect(ctx, cx, beatsY, cardW, beatsH, 12);
          ctx.fillStyle = '#1C282D';
          ctx.fill();
          ctx.strokeStyle = 'rgba(232, 173, 85, 0.48)';
          ctx.lineWidth = 1.4;
          ctx.stroke();

          // Top severity accent bar
          const accentColor =
            moment.severity === 'danger'
              ? '#E56358'
              : moment.severity === 'good'
                ? '#71BD88'
                : moment.severity === 'warn'
                  ? '#F1A543'
                  : '#E8AD55';
          ctx.save();
          drawRoundedRect(ctx, cx, beatsY, cardW, beatsH, 12);
          ctx.clip();
          ctx.fillStyle = accentColor;
          ctx.fillRect(cx, beatsY, cardW, 4);
          ctx.restore();

          // Beat pill + Day label
          drawRoundedRect(ctx, cx + 14, beatsY + 16, 66, 22, 6);
          ctx.fillStyle = 'rgba(232, 173, 85, 0.18)';
          ctx.fill();
          ctx.fillStyle = '#E8AD55';
          ctx.font = '700 11px Inter, system-ui, sans-serif';
          ctx.fillText(`BEAT ${idx + 1}`, cx + 25, beatsY + 31);

          ctx.textAlign = 'right';
          ctx.fillStyle = '#AEC0C1';
          ctx.font = '700 12px Inter, system-ui, sans-serif';
          ctx.fillText(`DAY ${moment.day}`, cx + cardW - 14, beatsY + 31);
          ctx.textAlign = 'left';

          // Beat Title
          const safeTitle = privacy.redactText(moment.title);
          ctx.fillStyle = '#F1EDE2';
          ctx.font = '700 17px Rajdhani, Inter, system-ui, sans-serif';
          const titleLines = wrapCanvasText(ctx, safeTitle, cardW - 28, 2);
          let ty = beatsY + 62;
          for (const line of titleLines) {
            ctx.fillText(line, cx + 14, ty);
            ty += 21;
          }

          // Divider
          ctx.strokeStyle = 'rgba(174, 192, 193, 0.16)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(cx + 14, ty - 6);
          ctx.lineTo(cx + cardW - 14, ty - 6);
          ctx.stroke();

          // Beat Detail
          const safeDetail = privacy.redactText(moment.detail);
          ctx.fillStyle = '#D7E0E0';
          ctx.font = '400 13px Inter, system-ui, sans-serif';
          const maxDetailLines = titleLines.length > 1 ? 5 : 6;
          const detailLines = wrapCanvasText(ctx, safeDetail, cardW - 28, maxDetailLines);
          let dy = ty + 14;
          for (const line of detailLines) {
            ctx.fillText(line, cx + 14, dy);
            dy += 18;
          }

          // Optional Place footer inside card
          if (moment.place) {
            const safePlace = privacy.redactText(moment.place);
            ctx.fillStyle = '#E8AD55';
            ctx.font = '600 11px Inter, system-ui, sans-serif';
            ctx.fillText(`• ${safePlace.slice(0, 28)}`, cx + 14, beatsY + beatsH - 14);
          }

          // Connector Arrow between beats
          if (idx < beatsCount - 1) {
            const ax = cx + cardW + arrowGap / 2;
            const ay = beatsY + beatsH / 2;
            ctx.strokeStyle = '#E8AD55';
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(ax - 7, ay);
            ctx.lineTo(ax + 6, ay);
            ctx.moveTo(ax + 1, ay - 5);
            ctx.lineTo(ax + 6, ay);
            ctx.lineTo(ax + 1, ay + 5);
            ctx.stroke();
          }
        });
      }

      // 6. Footer strip
      ctx.fillStyle = '#AEC0C1';
      ctx.font = '600 11px Inter, system-ui, sans-serif';
      ctx.fillText(
        hideNames
          ? `ANONYMIZED FRONTIER RECORD · DAY ${state.day}`
          : `COLONY CHRONICLE RECORD · DAY ${state.day}`,
        40,
        H - 36
      );
      ctx.textAlign = 'right';
      ctx.fillStyle = '#E8AD55';
      ctx.font = '700 11px Inter, system-ui, sans-serif';
      ctx.fillText('RIMFRONT · LOCAL SNAPSHOT', W - 40, H - 36);
      ctx.textAlign = 'left';

      // Trigger strictly local PNG download (zero network upload)
      const filename = `rimfront-story-day-${state.day}.png`;
      const triggerDownload = (href: string, shouldRevoke: boolean) => {
        const link = document.createElement('a');
        link.download = filename;
        link.href = href;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        if (shouldRevoke) {
          setTimeout(() => URL.revokeObjectURL(href), 1500);
        }
      };

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png')
      );
      if (blob) {
        triggerDownload(URL.createObjectURL(blob), true);
      } else {
        triggerDownload(canvas.toDataURL('image/png'), false);
      }

      setExportStatus('saved');
      window.setTimeout(() => setExportStatus('idle'), 2600);
    } catch {
      setExportStatus('error');
      window.setTimeout(() => setExportStatus('idle'), 2800);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0B1114]/84 flex items-center justify-center p-2 sm:p-4 safe-pad pointer-events-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Frontier Story Card"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[920px] max-h-[92dvh] flex flex-col rounded-2xl rim-panel-warm overflow-hidden text-[#F1EDE2]">
        {/* Modal Header */}
        <header className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-[#141E22] border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <BookOpen className="w-5 h-5 text-[#E8AD55] shrink-0" />
            <div className="min-w-0">
              <h2 className="rim-display text-base sm:text-lg font-bold uppercase tracking-wider text-[#E8AD55] truncate">
                Frontier Story Card
              </h2>
              <p className="text-[11px] text-[#AEC0C1] truncate">
                Local snapshot built strictly from your colony&apos;s real chronicle
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close story card"
            className="min-h-[44px] min-w-[44px] rounded-xl rim-btn-steel flex items-center justify-center text-[#F1EDE2] shrink-0 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-4 bg-[#11191C]">
          {/* ======================== LIVE VISUAL PREVIEW ======================== */}
          <section
            aria-label="Story card live preview"
            className="rounded-2xl bg-gradient-to-br from-[#19252A] via-[#11191C] to-[#0E1518] border-2 border-[#E8AD55]/80 p-3.5 sm:p-4 shadow-[0_12px_32px_rgba(0,0,0,0.5)] space-y-3.5"
          >
            {/* Preview Colony Header */}
            <div className="rounded-xl bg-[#1C282D] border border-[#E8AD55]/35 px-3.5 py-3 flex items-center justify-between gap-3 flex-wrap">
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#E8AD55]">
                  Frontier Chronicle
                </div>
                <div className="flex items-center gap-2 flex-wrap mt-0.5">
                  <h3 className="rim-display text-xl sm:text-2xl font-bold text-[#F1EDE2] leading-tight truncate">
                    {privacy.colonyLabel}
                  </h3>
                  {privacy.campLabel && (
                    <span
                      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#11191C] border text-xs font-semibold text-[#F1EDE2]"
                      style={{ borderColor: campBannerColor }}
                    >
                      <Flag className="w-3.5 h-3.5" style={{ color: campBannerColor }} />
                      <span>{privacy.campLabel}</span>
                    </span>
                  )}
                </div>
              </div>

              <div className="text-left sm:text-right shrink-0">
                <div className="rim-display text-lg font-bold text-[#E8AD55] rf-nums">
                  Day {state.day}
                </div>
                <div className="text-xs text-[#AEC0C1]">
                  {seasonLabel} &middot; {biomeLabel}
                </div>
              </div>
            </div>

            {/* Featured Colonist Portraits Strip */}
            <div className="rounded-xl bg-[#1C282D]/85 border border-white/10 px-3 py-2.5">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#AEC0C1] flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[#E8AD55]" />
                  Featured Colonists
                </span>
                <span className="text-[11px] text-[#AEC0C1] rf-nums">
                  {featuredPawns.length} / 3 portraits
                </span>
              </div>

              {featuredPawns.length === 0 ? (
                <p className="text-xs text-[#AEC0C1]">No colonists recorded yet.</p>
              ) : (
                <div
                  ref={portraitContainerRef}
                  className="grid grid-cols-1 sm:grid-cols-3 gap-2"
                >
                  {featuredPawns.map((pawn) => (
                    <div
                      key={pawn.id}
                      className="rounded-xl bg-[#11191C]/90 border border-white/10 p-2 flex items-center gap-2.5"
                    >
                      <div
                        className={`shrink-0 rounded-lg overflow-hidden border ${
                          pawn.dead ? 'border-[#E56358]/70' : 'border-[#E8AD55]/60'
                        }`}
                      >
                        <CharacterPortraitSVG pawn={pawn} size={52} memorial={pawn.dead} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="rim-display text-sm font-bold text-[#F1EDE2] truncate">
                            {privacy.pawnLabel(pawn)}
                          </span>
                          {pawn.dead && (
                            <Skull className="w-3.5 h-3.5 text-[#F08076] shrink-0" />
                          )}
                        </div>
                        <div className="text-[11px] text-[#AEC0C1] truncate">
                          {pawn.dead
                            ? 'Fallen Settler'
                            : pawn.isMayor || state.mayorId === pawn.id
                              ? 'Colony Mayor'
                              : pawn.backstory || 'Frontier Settler'}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 3 Connected Chronological Beats */}
            {selectedMoments.length === 0 ? (
              <div className="rounded-xl bg-[#1C282D] border border-white/10 p-5 text-center space-y-1.5">
                <p className="text-sm font-semibold text-[#F1EDE2]">
                  No Chronicle Moments Selected Yet
                </p>
                <p className="text-xs text-[#AEC0C1]">
                  Play forward or pick real events below to build your 3-beat Frontier Story Card.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 items-stretch">
                {selectedMoments.map((moment, idx) => {
                  const accent =
                    moment.severity === 'danger'
                      ? '#E56358'
                      : moment.severity === 'good'
                        ? '#71BD88'
                        : moment.severity === 'warn'
                          ? '#F1A543'
                          : '#E8AD55';
                  return (
                    <div key={moment.id} className="relative flex items-stretch gap-2">
                      <div className="flex-1 rounded-xl bg-[#1C282D] border border-[#E8AD55]/45 overflow-hidden flex flex-col">
                        <div className="h-1 w-full" style={{ backgroundColor: accent }} />
                        <div className="p-3 flex-1 flex flex-col">
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <span className="px-2 py-0.5 rounded bg-[#E8AD55]/20 text-[#E8AD55] text-[10px] font-bold uppercase tracking-wider">
                              Beat {idx + 1}
                            </span>
                            <span className="text-[11px] font-bold text-[#AEC0C1] rf-nums">
                              Day {moment.day}
                            </span>
                          </div>

                          <h4 className="rim-display text-base font-bold text-[#F1EDE2] leading-snug mb-1.5">
                            {privacy.redactText(moment.title)}
                          </h4>

                          <p className="text-xs text-[#D7E0E0] leading-relaxed flex-1">
                            {privacy.redactText(moment.detail)}
                          </p>

                          {moment.place && (
                            <div className="mt-2 pt-1.5 border-t border-white/10 text-[10px] text-[#E8AD55] flex items-center gap-1">
                              <MapPin className="w-3 h-3 shrink-0" />
                              <span className="truncate">{privacy.redactText(moment.place)}</span>
                            </div>
                          )}
                        </div>
                      </div>

                      {idx < selectedMoments.length - 1 && (
                        <div
                          className="hidden md:flex items-center justify-center text-[#E8AD55] shrink-0 -mr-1"
                          aria-hidden="true"
                        >
                          <ArrowRight className="w-4 h-4" />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* ======================== PRIVACY & EXPORT BAR ======================== */}
          <section className="rounded-2xl bg-[#1C282D] border border-white/10 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <label className="min-h-[44px] px-3 py-2 rounded-xl bg-[#11191C]/85 border border-white/10 hover:border-[#E8AD55]/45 flex items-center gap-2.5 cursor-pointer select-none transition">
              <input
                type="checkbox"
                checked={hideNames}
                onChange={(e) => setHideNames(e.target.checked)}
                className="w-5 h-5 accent-[#E8AD55] rounded cursor-pointer shrink-0"
              />
              <EyeOff className="w-4 h-4 text-[#E8AD55] shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#F1EDE2]">
                  Hide Colony &amp; Character Names
                </div>
                <div className="text-[11px] text-[#AEC0C1]">
                  Replaces names with &ldquo;Outpost&rdquo; &amp; &ldquo;Colonist A/B/C&rdquo;
                </div>
              </div>
            </label>

            <div className="flex items-center gap-2 flex-wrap">
              {arcPresets.length > 1 && (
                <button
                  type="button"
                  onClick={handleCycleArc}
                  className="min-h-[44px] min-w-[44px] px-3.5 rounded-xl rim-btn-steel text-xs font-bold flex items-center justify-center gap-1.5 transition"
                >
                  <RefreshCw className="w-4 h-4 text-[#E8AD55]" />
                  <span>Cycle Moments</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleSavePng}
                disabled={exportStatus === 'saving' || selectedMoments.length === 0}
                className="min-h-[44px] min-w-[44px] px-4 rounded-xl rim-btn-brass disabled:opacity-45 text-xs font-bold flex items-center justify-center gap-1.5 transition flex-1 sm:flex-initial"
              >
                {exportStatus === 'saved' ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Saved PNG!</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>{exportStatus === 'saving' ? 'Rendering...' : 'Save PNG'}</span>
                  </>
                )}
              </button>
            </div>
          </section>

          {exportStatus === 'error' && (
            <div className="rounded-xl bg-[#B9382F]/25 border border-[#E56358]/55 px-3 py-2 text-xs text-[#F08076]">
              Could not render PNG in this browser session. Please try again.
            </div>
          )}

          {/* ======================== CHRONICLE MOMENT SELECTOR ======================== */}
          <section className="rounded-2xl bg-[#1C282D] border border-white/10 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h3 className="rim-display text-sm font-bold uppercase tracking-wider text-[#E8AD55] flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" />
                  Select Up to 3 Real Chronicle Moments
                </h3>
                <p className="text-[11px] text-[#AEC0C1]">
                  Tap any real event to include or swap it on the card (always ordered chronologically).
                </p>
              </div>
              <span className="px-2 py-0.5 rounded-md bg-[#11191C] border border-white/10 text-[11px] font-bold text-[#E8AD55] rf-nums">
                {selectedMoments.length} / 3 Selected
              </span>
            </div>

            {allMoments.length === 0 ? (
              <p className="text-xs text-[#AEC0C1] py-2">
                No chronicle or memory entries recorded yet in {privacy.colonyLabel}.
              </p>
            ) : (
              <div className="max-h-[220px] overflow-y-auto space-y-1.5 pr-1">
                {allMoments.map((moment) => {
                  const isSelected = selectedIds.includes(moment.id);
                  const beatNum = isSelected
                    ? selectedMoments.findIndex((m) => m.id === moment.id) + 1
                    : null;
                  return (
                    <button
                      key={moment.id}
                      type="button"
                      onClick={() => handleToggleMoment(moment.id)}
                      aria-pressed={isSelected}
                      className={`w-full min-h-[44px] text-left rounded-xl px-3 py-2 border flex items-start justify-between gap-2.5 transition ${
                        isSelected
                          ? 'bg-[#26363B] border-[#E8AD55]/70 text-[#F1EDE2]'
                          : 'bg-[#11191C]/80 border-white/10 text-[#AEC0C1] hover:border-white/25 hover:text-[#F1EDE2]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-1.5 py-0.5 rounded bg-[#1C282D] text-[#E8AD55] text-[10px] font-bold rf-nums">
                            Day {moment.day}
                          </span>
                          <span className="text-xs font-bold text-[#F1EDE2] truncate">
                            {privacy.redactText(moment.title)}
                          </span>
                          <span className="text-[10px] uppercase tracking-wide text-[#AEC0C1]">
                            &middot; {moment.source}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#AEC0C1] line-clamp-1 mt-0.5">
                          {privacy.redactText(moment.detail)}
                        </p>
                      </div>

                      <span
                        className={`px-2 py-1 rounded-lg text-[11px] font-bold shrink-0 self-center ${
                          isSelected
                            ? 'bg-[#E8AD55] text-[#11191C]'
                            : 'bg-[#1C282D] text-[#AEC0C1] border border-white/10'
                        }`}
                      >
                        {isSelected ? `Beat ${beatNum}` : 'Add'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="pt-1 flex items-center gap-1.5 text-[11px] text-[#AEC0C1]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#71BD88] shrink-0" />
              <span>
                100% local image export (960&times;540 PNG). Never uploaded, never auto-sent.
              </span>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};

export default StoryCardModal;
