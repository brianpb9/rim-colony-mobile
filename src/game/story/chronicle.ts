import type { EventHistoryEntry, GameState, Pawn, PawnMemory } from '../types';
import { isLandingMemory } from './profileTimeline';

export interface StoryMoment {
  id: string;
  source: 'chronicle' | 'memory' | 'memorial';
  day: number;
  hour?: number;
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

const MEMORY_TITLES: Record<PawnMemory['kind'], string> = {
  wildlife_trail: 'Tracks in the Rain',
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
  wildlife_trail: 22,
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
export function extractRealStoryMoments(state: GameState): StoryMoment[] {
  const moments: StoryMoment[] = [];
  const seenKeys = new Set<string>();

  const colonyPawns = state.pawns.filter((p) => p.faction === 'colony' || p.faction === 'pet');

  // 1. Real Chronicle entries (state.eventHistory)
  const history: EventHistoryEntry[] = state.eventHistory ?? [];
  // Both logs are newest first. Keep insertion order for ties on the clock.
  for (const entry of [...history].reverse()) {
    const title = entry.title?.trim();
    const detail = entry.detail?.trim();
    if (!title && !detail) continue;

    const combined = `${title} ${detail}`;
    const normKey = entry.id || JSON.stringify([entry.day, entry.hour, title, detail]);
    if (seenKeys.has(normKey)) continue;
    seenKeys.add(normKey);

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
  const byEventId = new Map(moments.map((m) => [m.eventId, m] as const));
  const bySummary = new Map<string, StoryMoment>();
  for (const pawn of state.pawns) {
    if (pawn.faction !== 'colony') continue;
    for (const mem of [...(pawn.memories ?? [])].reverse()) {
      if (mem.kind === 'chat' || mem.kind === 'insult') continue;
      const summary = mem.summary?.trim();
      if (!summary) continue;

      if (isLandingMemory(mem)) {
        // The opening Chronicle entry already depicts the landing. Old
        // saves may still contain one copy per starting colonist.
        const touchdown = moments.find((m) =>
          m.source === 'chronicle' && m.day === mem.day && m.title === 'First Light on Drift-7'
        );
        if (touchdown) {
          if (!touchdown.actorIds.includes(pawn.id)) touchdown.actorIds.push(pawn.id);
          if (!touchdown.actorNames.includes(pawn.name)) touchdown.actorNames.push(pawn.name);
          continue;
        }
      }
      const key = JSON.stringify([mem.day, mem.hour, mem.kind, summary]);
      let existing = mem.eventId ? byEventId.get(mem.eventId) : bySummary.get(key);
      if (!mem.eventId && !existing) {
        // Old First Light saves recorded the homecoming twice with different
        // wording. Only match the known template for this scout on this day.
        const shortcut = mem.kind === 'expedition' &&
          /^Scouted the treeline with .+ and cleared a camp shortcut\.$/.test(summary);
        existing = moments.find((m) =>
          m.source === 'chronicle' && m.day === mem.day &&
          (mem.hour == null || m.hour === mem.hour) &&
          ((m.detail === summary && (m.actorIds.length === 0 || m.actorIds.includes(pawn.id))) ||
            (shortcut && m.title === pawn.name + ' Returned With a Shortcut!'))
        );
      }
      if (existing) {
        if (!existing.actorIds.includes(pawn.id)) existing.actorIds.push(pawn.id);
        if (!existing.actorNames.includes(pawn.name)) existing.actorNames.push(pawn.name);
        if (mem.otherId && !existing.actorIds.includes(mem.otherId)) existing.actorIds.push(mem.otherId);
        if (mem.otherName && !existing.actorNames.includes(mem.otherName)) existing.actorNames.push(mem.otherName);
        if (mem.place && !existing.place) existing.place = mem.place;
        if (!existing.tags.includes(mem.kind)) existing.tags.push(mem.kind);
        if (!mem.eventId) bySummary.set(key, existing);
        continue;
      }

      const actorIds = [pawn.id];
      const actorNames = [pawn.name];
      if (mem.otherId && !actorIds.includes(mem.otherId)) actorIds.push(mem.otherId);
      if (mem.otherName && !actorNames.includes(mem.otherName)) actorNames.push(mem.otherName);

      const kindTitle = mem.eventId==='life-place-table' ? 'A shared table' :
        mem.eventId==='life-place-hearth' ? 'Bowls by the fire' : MEMORY_TITLES[mem.kind] ?? 'Colony Memory';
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
        hour: mem.hour,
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
        byEventId.set(mem.eventId, moment);
      } else {
        bySummary.set(key, moment);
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

  // Untimed legacy memories follow the timed entries on their actual day.
  moments.sort((a, b) => a.day - b.day || (a.hour ?? 24) - (b.hour ?? 24));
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

export function buildRankedArcPresets(moments: StoryMoment[]): string[][] {
  if (moments.length === 0) return [];
  if (moments.length <= 3) {
    return [moments.map((m) => m.id)];
  }

  // Keep top 22 most significant moments in chronological order for fast scoring
  const pool = [...moments]
    .sort((a, b) => b.significance - a.significance || b.day - a.day)
    .slice(0, 22)
    .sort((a, b) => moments.indexOf(a) - moments.indexOf(b));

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
