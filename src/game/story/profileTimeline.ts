import type { PawnMemory } from '../types';

const SKILL_NAME_MAP: Record<string, string> = {
  construction: 'Construction',
  mining: 'Mining',
  growing: 'Growing',
  cooking: 'Cooking',
  medical: 'Medical',
  intellectual: 'Intellectual',
  shooting: 'Shooting',
  melee: 'Melee',
};

interface ParsedSkillEntry {
  prefix: string;
  actor: string;
  mentorTag?: string;
  skill: string;
  level?: number;
  delta: number;
  bareLevelOnly?: boolean;
}

interface SkillRun {
  rawEntries: string[];
  prefix: string;
  actor: string;
  mentorTag?: string;
  skill: string;
  levels: number[];
  totalDelta: number;
}

function parseSkillEntry(raw: string): ParsedSkillEntry | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let prefix = '';
  let body = trimmed;
  const prefixMatch = body.match(/^(D\d+\s+\d{1,2}:\d{2}\s*[—–-]\s*)(.+)$/);
  if (prefixMatch) {
    prefix = prefixMatch[1];
    body = prefixMatch[2].trim();
  }

  // Bare level continuation: "Lv 6", "Lv. 7", "Level 8"
  const bareLv = body.match(/^(?:Lv\.?\s*|Level\s+)(\d+)[!.\s]*$/i);
  if (bareLv) {
    return {
      prefix,
      actor: '',
      skill: '',
      level: Number(bareLv[1]),
      delta: 1,
      bareLevelOnly: true,
    };
  }

  // Mentoring format: "Kael mentored me in Construction (Lv.5)."
  const mentorMatch = body.match(
    /^([A-Za-z][A-Za-z0-9' -]{0,24}?)\s+mentored\s+(me|[A-Za-z][A-Za-z0-9' -]{0,24}?)\s+in\s+([A-Za-z]+)\s*\(?(?:Lv\.?\s*|Level\s+)(\d+)\)?[!.\s]*$/i
  );
  if (mentorMatch) {
    const canonicalSkill = SKILL_NAME_MAP[mentorMatch[3].toLowerCase()];
    if (canonicalSkill) {
      const target = mentorMatch[2].trim();
      return {
        prefix,
        actor: target.toLowerCase() === 'me' ? '' : target,
        mentorTag: mentorMatch[1].trim(),
        skill: canonicalSkill,
        level: Number(mentorMatch[4]),
        delta: 1,
      };
    }
  }

  // Level-up format: "Lina reached Construction Lv 5", "Construction Lv.5!"
  const levelMatch = body.match(
    /^(?:[★📖]\s*)?(?:([A-Za-z][A-Za-z0-9' -]{0,24}?)\s+(?:reached|leveled\s+up(?:\s+in)?|gained|improved)\s+)?([A-Za-z]+)\s+(?:Lv\.?\s*|Level\s+)(\d+)[!.\s]*$/i
  );
  if (levelMatch) {
    const canonicalSkill = SKILL_NAME_MAP[levelMatch[2].toLowerCase()];
    if (canonicalSkill) {
      return {
        prefix,
        actor: (levelMatch[1] ?? '').trim(),
        skill: canonicalSkill,
        level: Number(levelMatch[3]),
        delta: 1,
      };
    }
  }

  // Plus-delta format: "+1 Construction", "Lina: +1 Construction", "Lina gained +1 Construction"
  const deltaMatch = body.match(
    /^(?:([A-Za-z][A-Za-z0-9' -]{0,24}?)(?:\s*[:—–-]\s*|\s+gained\s+|\s+))?\+(\d+)\s+([A-Za-z]+)(?:\s+levels?)?[!.\s]*$/i
  );
  if (deltaMatch) {
    const canonicalSkill = SKILL_NAME_MAP[deltaMatch[3].toLowerCase()];
    if (canonicalSkill) {
      return {
        prefix,
        actor: (deltaMatch[1] ?? '').trim(),
        skill: canonicalSkill,
        delta: Math.max(1, Number(deltaMatch[2])),
      };
    }
  }

  return null;
}

function formatSkillRun(run: SkillRun): string {
  if (run.rawEntries.length <= 1) {
    return run.rawEntries[0] ?? '';
  }
  // Each entry records the level *after* one gain. Two entries for
  // levels 10 and 11 mean a rise from 9 to 11, in either log order.
  const levels = [...new Set(run.levels)].sort((a, b) => a - b);
  const count = run.totalDelta - run.levels.length + levels.length;
  const unit = count === 1 ? 'level' : 'levels';
  let core = `${run.skill} +${count} ${unit}`;
  if (levels.length > 0) {
    const first = levels[0];
    const last = levels[levels.length - 1];
    if (first > 0 && count === levels.length && last - first + 1 === count) {
      core += ` (Lv ${first - 1} → Lv ${last})`;
    } else {
      // Missing levels may have been earned independently of this mentor.
      core += ` (Lv ${levels.join(', ')})`;
    }
  }

  let body: string;
  if (run.mentorTag) {
    body = run.actor
      ? `${run.actor} — Mentored by ${run.mentorTag}: ${core}`
      : `Mentored by ${run.mentorTag}: ${core}`;
  } else if (run.actor) {
    body = `${run.actor}: ${core}`;
  } else {
    body = core;
  }

  return run.prefix ? `${run.prefix}${body}` : body;
}

/**
 * Collapses consecutive skill-up log entries for the same colonist & skill
 * into a single crisp summary line (e.g., "Lina: Construction +4 levels (Lv 4 → Lv 8)").
 */
export function coalesceSkillEntries(entries: string[]): string[] {
  const result: string[] = [];
  let run: SkillRun | null = null;

  const flush = () => {
    if (!run) return;
    result.push(formatSkillRun(run));
    run = null;
  };

  for (const raw of entries) {
    const parsed = parseSkillEntry(raw);
    if (!parsed) {
      flush();
      result.push(raw);
      continue;
    }

    if (parsed.bareLevelOnly) {
      if (run && parsed.level !== undefined) {
        run.rawEntries.push(raw);
        run.levels.push(parsed.level);
        run.totalDelta += parsed.delta;
      } else {
        flush();
        result.push(raw);
      }
      continue;
    }

    const canMerge =
      run !== null &&
      run.skill === parsed.skill &&
      run.actor.toLowerCase() === parsed.actor.toLowerCase() &&
      (run.mentorTag ?? '').toLowerCase() === (parsed.mentorTag ?? '').toLowerCase();

    if (canMerge && run) {
      run.rawEntries.push(raw);
      if (parsed.level !== undefined) run.levels.push(parsed.level);
      run.totalDelta += parsed.delta;
    } else {
      flush();
      run = {
        rawEntries: [raw],
        prefix: parsed.prefix,
        actor: parsed.actor,
        mentorTag: parsed.mentorTag,
        skill: parsed.skill,
        levels: parsed.level !== undefined ? [parsed.level] : [],
        totalDelta: parsed.delta,
      };
    }
  }

  flush();
  return result;
}

interface TimelineMemoryItem {
  memory: PawnMemory;
  summary: string;
  coalescedCount: number;
  daySpan?: string;
}

export function isLandingMemory(m: PawnMemory): boolean {
  return (m.kind === 'feast' || m.kind === 'recruited') && m.summary?.startsWith('Landed on Drift-7 as ');
}

export function buildCoalescedTimelineMemories(input: PawnMemory[]): TimelineMemoryItem[] {
  // A permanent arrival milestone is rendered beneath this list. Old saves
  // stored a second copy as a feast and later migrations relabeled it.
  const memories = input.filter((m) => !isLandingMemory(m));
  const items: TimelineMemoryItem[] = [];
  let i = 0;

  while (i < memories.length) {
    const current = memories[i];
    if (current.kind === 'mentored' && parseSkillEntry(current.summary)) {
      const group: PawnMemory[] = [current];
      let j = i + 1;
      while (j < memories.length && memories[j].kind === 'mentored') {
        const candidateSummaries = [...group.map((m) => m.summary), memories[j].summary];
        if (coalesceSkillEntries(candidateSummaries).length === 1) {
          group.push(memories[j]);
          j += 1;
        } else {
          break;
        }
      }
      if (group.length > 1) {
        const coalesced = coalesceSkillEntries(group.map((m) => m.summary))[0] ?? current.summary;
        const minDay = Math.min(...group.map((m) => m.day));
        const maxDay = Math.max(...group.map((m) => m.day));
        items.push({
          memory: current,
          summary: coalesced,
          coalescedCount: group.length,
          daySpan: minDay !== maxDay ? `Days ${minDay}–${maxDay}` : undefined,
        });
        i = j;
        continue;
      }
    }

    items.push({
      memory: current,
      summary: current.summary,
      coalescedCount: 1,
    });
    i += 1;
  }

  return items;
}
