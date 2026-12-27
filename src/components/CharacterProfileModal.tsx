import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Award,
  BookOpen,
  Brain,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Cpu,
  Crosshair,
  Crown,
  Flame,
  Hammer,
  Heart,
  HeartHandshake,
  HeartPulse,
  HelpCircle,
  Link2,
  Lock,
  MapPin,
  Moon,
  Network,
  PawPrint,
  Shield,
  Skull,
  Smile,
  Sparkles,
  Star,
  Swords,
  Users,
  Utensils,
  Wrench,
  X,
} from 'lucide-react';
import { explainWhyNotWorking, getRolePriority } from '../game/ai/utility';
import { getPawnJourney } from '../game/character/journey';
import {
  EXPRESSION_LABELS,
  resolveExpression,
} from '../game/character/expressions';
import {
  HAIR_COLORS,
  ROLE_LABELS,
  SHIRT_COLORS,
  SKIN_TONES,
  TECH_TREE,
  TRAIT_POOL,
  WEAPONS,
} from '../game/constants';
import {
  canAfford,
  commandRescuePawn,
  craftFlakArmor,
  craftWeapon,
  equipColonistWeapon,
  getPawnImpairment,
  installBionicUpgrade,
  setPawnPriority,
  setPawnSchedule,
  toggleDraft,
  togglePawnPinned,
  canApplyAidNow,
  useFieldMedkit,
} from '../game/engine';
import { getColonistBonds, getRelation } from '../game/social/social';
import type {
  BodyPartSlot,
  ColonyMemorial,
  GameState,
  Pawn,
  PawnMemory,
  RelationEdge,
  RoleType,
  SchedulePreset,
  SkillKey,
  WeaponType,
} from '../game/types';
import { CharacterPortraitSVG } from './CharacterPortraitSVG';
import {
  BODY_PART_NAMES,
  BODY_PART_STATUS_COLORS,
  BODY_PART_STATUS_LABELS,
  type BodyPartId,
  HealthBodyMapSVG,
  deriveBodyPartsFromPawn,
} from './HealthBodyMapSVG';
import { ResourceCostPills } from './ResourceIcon';

export type ProfileTab =
  | 'overview'
  | 'health'
  | 'skills'
  | 'gear'
  | 'social'
  | 'mind'
  | 'story';

export interface CharacterProfileModalProps {
  state: GameState;
  pawnId: string;
  initialTab?: ProfileTab;
  onSelectPawn: (pawnId: string) => void;
  onLocate: (x: number, y: number) => void;
  onOpenWorld?: () => void;
  onClose: () => void;
  onMutate: () => void;
}

const ALL_SKILLS: Array<{
  key: SkillKey;
  label: string;
  specialty: string;
  role?: RoleType;
}> = [
  { key: 'construction', label: 'Construction', specialty: 'Builder', role: 'builder' },
  { key: 'mining', label: 'Mining', specialty: 'Miner', role: 'miner' },
  { key: 'growing', label: 'Growing', specialty: 'Botanist', role: 'grower' },
  { key: 'cooking', label: 'Cooking', specialty: 'Chef', role: 'cook' },
  { key: 'medical', label: 'Medical', specialty: 'Surgeon', role: 'doctor' },
  { key: 'intellectual', label: 'Intellectual', specialty: 'Researcher', role: 'researcher' },
  { key: 'shooting', label: 'Shooting', specialty: 'Marksman' },
  { key: 'melee', label: 'Melee', specialty: 'Vanguard' },
];

const ALL_ROLES: RoleType[] = [
  'builder',
  'miner',
  'grower',
  'cook',
  'doctor',
  'hauler',
  'researcher',
];

const ROLE_SKILL_MAP: Partial<Record<RoleType, SkillKey>> = {
  builder: 'construction',
  miner: 'mining',
  grower: 'growing',
  cook: 'cooking',
  doctor: 'medical',
  researcher: 'intellectual',
};

const SCHEDULE_OPTIONS: Array<{
  id: SchedulePreset;
  label: string;
  hours: string;
  desc: string;
}> = [
  {
    id: 'standard',
    label: 'Standard',
    hours: 'Sleep 22:00–05:30',
    desc: 'Daytime shift with evening hearth social window (18:00–21:30).',
  },
  {
    id: 'night_owl',
    label: 'Night Owl',
    hours: 'Sleep 10:00–17:00',
    desc: 'Works overnight with dawn hearth break (06:00–09:00). Ideal for Night Owls.',
  },
  {
    id: 'workaholic',
    label: 'Workaholic',
    hours: 'Sleep 23:00–04:00',
    desc: 'Extended frontier work hours with minimal sleep window.',
  },
  {
    id: 'leisure',
    label: 'Leisure',
    hours: 'Sleep 21:30–06:30',
    desc: 'Generous rest and afternoon recreation (16:00–21:30) to recover mood.',
  },
];

const CRAFTABLE_WEAPONS: WeaponType[] = [
  'club',
  'knife',
  'bow',
  'pistol',
  'rifle',
  'smg',
  'charge_rifle',
];

const ALL_EQUIPPABLE_STASH_ORDER: WeaponType[] = [
  'charge_rifle',
  'rifle',
  'smg',
  'pistol',
  'bow',
  'knife',
  'club',
];

function formatDurationSec(sec: number): string {
  const clamped = Math.max(0, Math.ceil(sec));
  if (clamped >= 60) {
    const mins = Math.floor(clamped / 60);
    const rem = clamped % 60;
    return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
  }
  return `${clamped}s`;
}

function getSpecializationTitle(pawn: Pawn): { title: string; skillLabel: string; level: number } {
  let best = ALL_SKILLS[0];
  let bestVal = -1;
  for (const s of ALL_SKILLS) {
    const val = pawn.skills[s.key] ?? 0;
    if (val > bestVal) {
      bestVal = val;
      best = s;
    }
  }
  const tier =
    bestVal >= 13 ? 'Master' : bestVal >= 9 ? 'Expert' : bestVal >= 5 ? 'Skilled' : 'Apprentice';
  return {
    title: `${tier} ${best.specialty}`,
    skillLabel: best.label,
    level: bestVal,
  };
}

function getDefaultSelectedLimb(pawn: Pawn): BodyPartId {
  if (pawn.bodyParts) {
    const slots: BodyPartSlot[] = ['head', 'torso', 'left_arm', 'right_arm', 'left_leg', 'right_leg'];
    const bleedingSlot = slots.find((s) => (pawn.bodyParts?.[s]?.bleeding ?? 0) > 0.02);
    if (bleedingSlot) return bleedingSlot;
    const criticalSlot = slots.find((s) => pawn.bodyParts?.[s]?.status === 'critical');
    if (criticalSlot) return criticalSlot;
    const woundedSlot = slots.find((s) => pawn.bodyParts?.[s]?.status === 'wounded');
    if (woundedSlot) return woundedSlot;
    const bruisedSlot = slots.find((s) => pawn.bodyParts?.[s]?.status === 'bruised');
    if (bruisedSlot) return bruisedSlot;
  }
  return 'torso';
}

function getLimbImpactSummary(slot: BodyPartId, pawn: Pawn): string {
  const imp = getPawnImpairment(pawn);
  const movePct = Math.round(imp.moveMult * 100);
  const workPct = Math.round(imp.workMult * 100);
  const accPct = Math.round(imp.accuracyMult * 100);
  switch (slot) {
    case 'head':
      return `Governs sight & focus. Current shooting accuracy: ${accPct}%.`;
    case 'torso':
      return `Vital core structure. Protects overall vitality (${Math.ceil(pawn.hp)}/${pawn.maxHp} HP).`;
    case 'left_arm':
      return pawn.hasBionic
        ? `Bionic servo-arm installed (+30% speed/work). Current work efficiency: ${workPct}%, accuracy: ${accPct}%.`
        : `Affects manipulation & aiming. Current work efficiency: ${workPct}%, accuracy: ${accPct}%.`;
    case 'right_arm':
      return `Affects manipulation & aiming. Current work efficiency: ${workPct}%, accuracy: ${accPct}%.`;
    case 'left_leg':
    case 'right_leg':
      return `Governs stride & dodge speed. Current movement capacity: ${movePct}%.`;
  }
}

function formatRelationTag(status: RelationEdge['status']): {
  label: string;
  color: string;
  bg: string;
} {
  switch (status) {
    case 'spouse':
      return { label: 'Spouse', color: '#E8AD55', bg: 'rgba(232, 173, 85, 0.2)' };
    case 'lover':
      return { label: 'Partner', color: '#F08076', bg: 'rgba(240, 128, 118, 0.2)' };
    case 'friend':
      return { label: 'Friend', color: '#71BD88', bg: 'rgba(113, 189, 136, 0.18)' };
    case 'rival':
      return { label: 'Rival', color: '#E56358', bg: 'rgba(229, 99, 88, 0.22)' };
    case 'ex':
      return { label: 'Former Partner', color: '#F1A543', bg: 'rgba(241, 165, 67, 0.18)' };
    case 'acquaintance':
      return { label: 'Acquaintance', color: '#65B5CE', bg: 'rgba(101, 181, 206, 0.16)' };
    case 'stranger':
    default:
      return { label: 'Stranger', color: '#AEC0C1', bg: 'rgba(174, 192, 193, 0.12)' };
  }
}

function formatMemoryKind(kind: PawnMemory['kind']): string {
  switch (kind) {
    case 'saved_life':
      return 'Life Saved';
    case 'fought_together':
      return 'Battle Bond';
    case 'chat':
      return 'Hearth Chat';
    case 'insult':
      return 'Clash';
    case 'social_fight':
      return 'Brawl';
    case 'romance':
      return 'Romance';
    case 'wedding':
      return 'Wedding';
    case 'grief':
      return 'Grief';
    case 'masterwork':
      return 'Masterwork';
    case 'expedition':
      return 'Expedition';
    case 'mentored':
      return 'Mentored';
    case 'betrayal':
      return 'Betrayal';
    case 'raid_survived':
      return 'Colony Defense';
    case 'river_light':
      return 'The River Lantern';
    case 'feast':
      return 'Colony Feast';
    case 'recruited':
      return 'Joined Colony';
    case 'witnessed_death':
      return 'Loss';
    case 'owed_life':
      return 'Life Debt';
    case 'broken_promise':
      return 'Broken Promise';
    case 'kept_promise':
      return 'Promise Kept';
    case 'reciprocity':
      return 'Repaid Favor';
    default:
      return 'Memory';
  }
}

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
  const count = run.totalDelta;
  const unit = count === 1 ? 'level' : 'levels';
  let core = `${run.skill} +${count} ${unit}`;
  if (run.levels.length >= 2) {
    const low = Math.min(...run.levels);
    const high = Math.max(...run.levels);
    core += low !== high ? ` (Lv ${low} → Lv ${high})` : ` (Lv ${high})`;
  } else if (run.levels.length === 1) {
    core += ` (Lv ${run.levels[0]})`;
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
 * into a single crisp summary line (e.g., "Lina: Construction +4 levels (Lv 5 → Lv 8)").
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

const DEFINING_MEMORY_PRIORITY: PawnMemory['kind'][] = [
  'saved_life',
  'owed_life',
  'reciprocity',
  'river_light',
  'raid_survived',
  'grief',
  'wedding',
];

const SECONDARY_DEFINING_PRIORITY: PawnMemory['kind'][] = [
  'witnessed_death',
  'kept_promise',
  'broken_promise',
  'betrayal',
  'fought_together',
  'masterwork',
  'expedition',
  'romance',
];

/**
 * Picks 1 real Life-Defining Event from a pawn's actual memories.
 * Strictly returns null if no real defining/milestone memories exist (never invented).
 */
export function pickLifeDefiningMemory(memories?: PawnMemory[]): PawnMemory | null {
  if (!memories || memories.length === 0) return null;
  let best: PawnMemory | null = null;
  let bestRank = Number.POSITIVE_INFINITY;
  let bestWeight = -1;

  for (const mem of memories) {
    const primaryIdx = DEFINING_MEMORY_PRIORITY.indexOf(mem.kind);
    const secondaryIdx =
      primaryIdx === -1 ? SECONDARY_DEFINING_PRIORITY.indexOf(mem.kind) : -1;
    if (primaryIdx === -1 && secondaryIdx === -1) continue;

    const rank =
      primaryIdx !== -1 ? primaryIdx : DEFINING_MEMORY_PRIORITY.length + secondaryIdx;
    const weight = Math.abs(mem.moodDelta) + Math.abs(mem.opinionDelta) * 0.5;
    if (
      rank < bestRank ||
      (rank === bestRank &&
        (weight > bestWeight || (weight === bestWeight && mem.day > (best?.day ?? -1))))
    ) {
      best = mem;
      bestRank = rank;
      bestWeight = weight;
    }
  }

  return best;
}

interface TimelineMemoryItem {
  memory: PawnMemory;
  summary: string;
  coalescedCount: number;
  daySpan?: string;
}

function buildCoalescedTimelineMemories(memories: PawnMemory[]): TimelineMemoryItem[] {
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

function buildHumanMindSummary(
  state: GameState,
  pawn: Pawn,
  impairment: ReturnType<typeof getPawnImpairment>
): { headline: string; narrative: string } {
  const name = pawn.name;
  const foodPct = Math.round(pawn.food);
  const restPct = Math.round(pawn.rest);
  const moodPct = Math.round(pawn.mood);
  const joyPct = Math.round(pawn.joy ?? 75);

  if (pawn.dead) {
    return {
      headline: 'In Memory',
      narrative: `${name} has fallen, leaving behind their story in ${state.colonyName}.`,
    };
  }

  let firstSentence: string;
  let headline: string;

  const journey = getPawnJourney(state, pawn);
  if (journey) {
    headline = journey.summary;
    firstSentence = journey.isScout
      ? `${name} is searching the trail for ${state.firstLight?.missingFriendName ?? 'the missing traveler'}.`
      : `${name} is away from camp on a frontier expedition.`;
  } else if (pawn.downed) {
    headline = 'Needs Urgent Rescue';
    firstSentence = `${name} is incapacitated and unable to move on their own — a teammate needs to carry them to a bed and tend their wounds.`;
  } else if (pawn.mentalBreakUntil > state.gameTime) {
    const breakName = (pawn.mentalBreakType ?? 'stress').replace(/_/g, ' ');
    headline = 'Overwhelmed by Stress';
    firstSentence = `${name} is overwhelmed and currently experiencing a ${breakName} mental break, ignoring normal colony work until their nerves settle.`;
  } else if (pawn.drafted) {
    headline = 'Under Combat Orders';
    firstSentence = `${name} is holding position under direct combat orders${pawn.inCover ? ' behind ballistic cover' : ''}, watching for threats instead of routine chores.`;
  } else if (pawn.job.type === 'eat') {
    headline = 'Stopping for a Meal';
    firstSentence = `${name} stepped away to eat because their hunger dropped to ${foodPct}% Food.`;
  } else if (pawn.job.type === 'sleep') {
    headline = 'Recovering Energy';
    firstSentence = `${name} is getting some sleep (${restPct}% Rest) to recover strength for the next shift.`;
  } else if (pawn.job.type === 'socialize') {
    headline = 'Taking a Breather';
    firstSentence = `${name} is taking a short break to unwind and connect with the crew (Mood ${moodPct}%, Joy ${joyPct}%).`;
  } else if (pawn.job.type === 'tend' || pawn.job.type === 'rescue') {
    headline = 'Helping a Teammate';
    firstSentence = `${name} dropped routine tasks to help an injured teammate — currently ${pawn.job.label.toLowerCase()}.`;
  } else if (pawn.job.type === 'idle') {
    headline = 'Between Tasks';
    firstSentence = `${name} is currently taking a quiet moment because no queued task matches their enabled work priorities nearby.`;
  } else {
    headline = pawn.job.label;
    firstSentence = `${name} is focused on ${pawn.job.label.toLowerCase()} because it is the most helpful available job matching their work priorities right now.`;
  }

  // Second sentence: personal human context (injuries, urgent needs, promise/grief/memory, or top thought)
  const isActivelyWorking =
    !pawn.awayOnExpeditionId &&
    !pawn.downed &&
    pawn.job.type !== 'sleep' &&
    pawn.job.type !== 'eat' &&
    pawn.job.type !== 'socialize' &&
    pawn.job.type !== 'idle';

  const injuredLimbs = impairment.woundedParts
    .slice(0, 2)
    .map((slot) => BODY_PART_NAMES[slot]?.full.toLowerCase() ?? slot.replace('_', ' '));

  let secondSentence: string;
  if (injuredLimbs.length > 0 || pawn.bleeding > 0.05 || pawn.illness) {
    const limbList =
      injuredLimbs.length > 0
        ? `an injured ${injuredLimbs.join(' and ')}`
        : pawn.illness
          ? `${pawn.illness.name.toLowerCase()}`
          : 'active wounds';
    const bleedNote = pawn.bleeding > 0.05 ? ' with active bleeding' : '';
    if (isActivelyWorking) {
      secondSentence = `Even so, they are pushing through ${limbList}${bleedNote}, which slows their pace — a Field Medkit or rest in bed will help them recover.`;
    } else {
      secondSentence = `Their body is still dealing with ${limbList}${bleedNote}, so keeping them tended and fed will speed up recovery.`;
    }
  } else if (foodPct < 28 || restPct < 25) {
    secondSentence =
      foodPct < 28
        ? `They are getting quite hungry (${foodPct}% Food), so they will likely pause for a meal soon.`
        : `Fatigue is catching up (${restPct}% Rest), so they will need a bed before long.`;
  } else {
    const activePromise = (state.activePromises ?? []).find(
      (pr) => pr.status === 'active' && pr.pawnId === pawn.id
    );
    const recentGrief = (pawn.memories ?? []).find(
      (m) =>
        (m.kind === 'grief' ||
          m.kind === 'witnessed_death' ||
          m.kind === 'betrayal' ||
          m.kind === 'broken_promise') &&
        state.day - m.day <= 4
    );
    const recentWarmMem = (pawn.memories ?? []).find(
      (m) =>
        (m.kind === 'saved_life' ||
          m.kind === 'reciprocity' ||
          m.kind === 'wedding' ||
          m.kind === 'romance' ||
          m.kind === 'feast' ||
          m.kind === 'masterwork' ||
          m.kind === 'kept_promise') &&
        state.day - m.day <= 3
    );
    const owedPawn = pawn.owedLifeTo
      ? state.pawns.find((p) => p.id === pawn.owedLifeTo) ?? null
      : null;
    const topThought = [...pawn.thoughts].sort(
      (a, b) => Math.abs(b.moodDelta) - Math.abs(a.moodDelta)
    )[0];

    if (activePromise) {
      secondSentence = `What is foremost on their mind is your promise: "${activePromise.label}" (expected by Day ${activePromise.deadlineDay}).`;
    } else if (recentGrief) {
      secondSentence = `They are still carrying heavy grief from Day ${recentGrief.day} (${recentGrief.summary}).`;
    } else if (owedPawn) {
      secondSentence = `They still hold deep gratitude toward ${owedPawn.name} for saving their life.`;
    } else if (recentWarmMem) {
      secondSentence = `Their spirits are lifted by a recent memory from Day ${recentWarmMem.day}: ${recentWarmMem.summary}.`;
    } else if (topThought) {
      secondSentence =
        topThought.moodDelta < 0
          ? `What is weighing on them most right now is "${topThought.label}" (${topThought.moodDelta} mood).`
          : `They are in good spirits thanks to "${topThought.label}" (+${topThought.moodDelta} mood).`;
    } else {
      secondSentence = `Their everyday needs are steady (Food ${foodPct}%, Rest ${restPct}%, Mood ${moodPct}%), letting them focus calmly on colony life.`;
    }
  }

  return {
    headline,
    narrative: `${firstSentence} ${secondSentence}`,
  };
}

export const CharacterProfileModal: React.FC<CharacterProfileModalProps> = ({
  state,
  pawnId,
  initialTab,
  onSelectPawn,
  onLocate,
  onOpenWorld,
  onClose,
  onMutate,
}) => {
  const [activeTab, setActiveTab] = useState<ProfileTab>(initialTab ?? 'overview');
  const [socialView, setSocialView] = useState<'list' | 'graph'>('list');
  const [showScoreBreakdown, setShowScoreBreakdown] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab ?? 'overview');
  }, [initialTab]);

  const livingColonists = useMemo(
    () => state.pawns.filter((p) => p.faction === 'colony' && !p.dead),
    [state.pawns]
  );

  const pawn = useMemo(
    () => state.pawns.find((p) => p.id === pawnId) ?? livingColonists[0] ?? null,
    [state.pawns, pawnId, livingColonists]
  );

  const [selectedPart, setSelectedPart] = useState<BodyPartId>(() =>
    pawn ? getDefaultSelectedLimb(pawn) : 'torso'
  );

  useEffect(() => {
    if (pawn) {
      setSelectedPart(getDefaultSelectedLimb(pawn));
    }
  }, [pawn?.id]);

  // Keyboard shortcuts: Escape to close, Left/Right to cycle living colonists
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (livingColonists.length > 1 && pawn && !pawn.dead && pawn.faction === 'colony') {
        const idx = livingColonists.findIndex((c) => c.id === pawn.id);
        if (idx >= 0 && e.key === 'ArrowLeft') {
          e.preventDefault();
          const prev = livingColonists[(idx - 1 + livingColonists.length) % livingColonists.length];
          onSelectPawn(prev.id);
        } else if (idx >= 0 && e.key === 'ArrowRight') {
          e.preventDefault();
          const next = livingColonists[(idx + 1) % livingColonists.length];
          onSelectPawn(next.id);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [livingColonists, onClose, onSelectPawn, pawn]);

  if (!pawn) {
    return null;
  }

  const isColony = pawn.faction === 'colony';
  const isAliveColony = isColony && !pawn.dead;
  const isHardPaused = state.speed === 0 && !canApplyAidNow(state, pawn);
  const isMayor = Boolean(pawn.isMayor || state.mayorId === pawn.id);

  const hasHostiles = state.pawns.some(
    (p) => (p.faction === 'raider' || p.faction === 'animal') && !p.dead && !p.downed
  );
  const isRally = Boolean(state.rallyUntil && state.rallyUntil > state.gameTime);
  const expression = resolveExpression(pawn, hasHostiles, isRally);
  const expressionLabel = EXPRESSION_LABELS[expression];
  const journey = getPawnJourney(state, pawn);

  const traitDef = TRAIT_POOL.find((t) => t.name === pawn.trait);
  const currentIdx = livingColonists.findIndex((c) => c.id === pawn.id);
  const canCycle = livingColonists.length > 1;

  const handlePrevColonist = () => {
    if (!canCycle) return;
    const base = currentIdx >= 0 ? currentIdx : 0;
    const prev = livingColonists[(base - 1 + livingColonists.length) % livingColonists.length];
    onSelectPawn(prev.id);
  };

  const handleNextColonist = () => {
    if (!canCycle) return;
    const base = currentIdx >= 0 ? currentIdx : 0;
    const next = livingColonists[(base + 1) % livingColonists.length];
    onSelectPawn(next.id);
  };

  const impairment = getPawnImpairment(pawn);
  const derivedParts = deriveBodyPartsFromPawn(pawn);
  const selectedLivePart = pawn.bodyParts?.[selectedPart];
  const selectedDerived = derivedParts[selectedPart];

  const hasHealthAlert =
    !pawn.dead &&
    (pawn.downed ||
      pawn.bleeding > 0.05 ||
      Boolean(pawn.illness) ||
      impairment.woundedParts.length > 0);
  const hasMindAlert =
    isAliveColony && (pawn.mood < 35 || pawn.mentalBreakUntil > state.gameTime);

  const medkitCooldownLeft =
    pawn.medicalRecoveryUntil && pawn.medicalRecoveryUntil > state.gameTime
      ? Math.ceil(pawn.medicalRecoveryUntil - state.gameTime)
      : 0;
  const needsMedical =
    isAliveColony &&
    (pawn.downed || pawn.bleeding > 0 || pawn.hp < pawn.maxHp || Boolean(pawn.illness));
  const medkitDisabled =
    Boolean(pawn.awayOnExpeditionId) ||
    !needsMedical ||
    isHardPaused ||
    state.resources.medicine < 1 ||
    (medkitCooldownLeft > 0 && pawn.bleeding <= 0);
  const medkitReason = !isAliveColony
    ? 'Cannot apply Field Medkit to this unit.'
    : !needsMedical
      ? `${pawn.name} has no active injuries or illness.`
      : isHardPaused
        ? 'Simulation is manually paused — unpause to apply Field Medkit.'
        : state.resources.medicine < 1
          ? 'No Medicine in colony stockpile.'
          : medkitCooldownLeft > 0 && pawn.bleeding <= 0
            ? `Recently stabilized — ready again in ${medkitCooldownLeft}s.`
            : 'Stops bleeding, tends open wounds & restores +18 HP (1 Medicine).';

  const handleApplyMedkit = () => {
    if (medkitDisabled) return;
    if (useFieldMedkit(state, pawn.id)) {
      onMutate();
    }
  };

  const bionicTechUnlocked = Boolean(
    state.research.unlocked.medicine_craft || state.research.unlocked.armory
  );
  const canInstallBionic =
    isAliveColony &&
    !pawn.hasBionic &&
    bionicTechUnlocked &&
    state.resources.steel >= 40 &&
    state.resources.medicine >= 2;

  const armoryUnlocked = Boolean(state.research.unlocked.armory);
  const canCraftVest =
    isAliveColony && !pawn.hasArmor && armoryUnlocked && state.resources.steel >= 15;

  const lifeStats = pawn.lifeStats ?? {
    joinedDay: 1,
    structuresBuilt: 0,
    mealsCooked: 0,
    raidersDowned: 0,
    alliesRescued: 0,
    patientsTended: 0,
    cropsHarvested: 0,
    tilesMined: 0,
    researchPoints: 0,
    expeditionsReturned: 0,
  };

  const weaponDef = WEAPONS[pawn.weapon] ?? WEAPONS.fists;
  const ownedStashWeapons = ALL_EQUIPPABLE_STASH_ORDER.filter(
    (w) => (state.weaponStash?.[w] ?? 0) > 0
  );

  // Social bonds: live getColonistBonds + remaining living colonists so graph/list is always grounded in live crew
  const socialBonds = useMemo(() => {
    const direct = getColonistBonds(state, pawn.id);
    const seen = new Set(direct.map((b) => b.other.id));
    const combined = [...direct];
    for (const col of state.pawns) {
      if (col.faction === 'colony' && !col.dead && col.id !== pawn.id && !seen.has(col.id)) {
        combined.push({ other: col, edge: getRelation(state, pawn.id, col.id) });
      }
    }
    return combined;
  }, [state, pawn.id]);

  const bondedPet = useMemo(() => {
    if (pawn.bondedPetId) {
      return state.pawns.find((p) => p.id === pawn.bondedPetId && !p.dead) ?? null;
    }
    return state.pawns.find((p) => p.faction === 'pet' && !p.dead) ?? null;
  }, [state.pawns, pawn.bondedPetId]);

  const owedLifePawn = useMemo(
    () => (pawn.owedLifeTo ? state.pawns.find((p) => p.id === pawn.owedLifeTo) ?? null : null),
    [state.pawns, pawn.owedLifeTo]
  );

  const specialization = getSpecializationTitle(pawn);
  const whyDiagnostics = journey ? [journey.summary] : explainWhyNotWorking(state, pawn);
  const sortedThoughts = [...pawn.thoughts].sort(
    (a, b) => Math.abs(b.moodDelta) - Math.abs(a.moodDelta)
  );
  const allScars = useMemo(() => {
    const list: string[] = [...(pawn.scars ?? [])];
    if (pawn.bodyParts) {
      for (const slot of Object.keys(pawn.bodyParts) as BodyPartSlot[]) {
        const bp = pawn.bodyParts[slot];
        if (bp.scarred) {
          const entry = `${BODY_PART_NAMES[slot].full} scar${bp.injuryLabel ? ` (${bp.injuryLabel})` : ''}`;
          if (!list.includes(entry)) list.push(entry);
        }
      }
    }
    return list;
  }, [pawn.bodyParts, pawn.scars]);

  const definingMemory = useMemo(
    () => pickLifeDefiningMemory(pawn.memories),
    [pawn.memories]
  );

  const definingSharedPeers = useMemo(() => {
    if (!definingMemory?.eventId) return [];
    const targetEventId = definingMemory.eventId;
    return state.pawns
      .filter(
        (other) =>
          other.id !== pawn.id &&
          (other.memories ?? []).some((m) => m.eventId === targetEventId)
      )
      .map((other) => other.name);
  }, [definingMemory?.eventId, pawn.id, state.pawns]);

  const definingOtherPawn = useMemo(() => {
    if (!definingMemory?.otherId) return null;
    return state.pawns.find((other) => other.id === definingMemory.otherId) ?? null;
  }, [definingMemory?.otherId, state.pawns]);

  const timelineMemories = useMemo(
    () => buildCoalescedTimelineMemories(pawn.memories ?? []),
    [pawn.memories]
  );

  const tabs: Array<{
    id: ProfileTab;
    label: string;
    icon: React.ReactNode;
    alert?: boolean;
  }> = [
    { id: 'overview', label: 'Overview', icon: <Activity className="w-3.5 h-3.5" /> },
    { id: 'health', label: 'Health', icon: <HeartPulse className="w-3.5 h-3.5" />, alert: hasHealthAlert },
    { id: 'skills', label: 'Skills & Work', icon: <Wrench className="w-3.5 h-3.5" /> },
    { id: 'gear', label: 'Gear', icon: <Swords className="w-3.5 h-3.5" /> },
    { id: 'social', label: 'Social', icon: <Users className="w-3.5 h-3.5" /> },
    { id: 'mind', label: 'Mind & Why?', icon: <Brain className="w-3.5 h-3.5" />, alert: hasMindAlert },
    { id: 'story', label: 'Life Story', icon: <BookOpen className="w-3.5 h-3.5" /> },
  ];

  const needItems = [
    {
      key: 'hp',
      label: 'Health',
      value: Math.round((pawn.hp / Math.max(1, pawn.maxHp)) * 100),
      display: `${Math.ceil(pawn.hp)}/${pawn.maxHp}`,
      color: pawn.hp / Math.max(1, pawn.maxHp) >= 0.65 ? '#71BD88' : pawn.hp / Math.max(1, pawn.maxHp) >= 0.35 ? '#F1A543' : '#E56358',
      icon: <Heart className="w-3.5 h-3.5 text-[#E56358]" />,
    },
    {
      key: 'mood',
      label: 'Mood',
      value: Math.round(pawn.mood),
      display: `${Math.round(pawn.mood)}%`,
      sub: `Target ${Math.round(pawn.targetMood)}%`,
      color: pawn.mood >= 60 ? '#71BD88' : pawn.mood >= 32 ? '#F1A543' : '#E56358',
      icon: <Sparkles className="w-3.5 h-3.5 text-[#E8AD55]" />,
    },
    {
      key: 'food',
      label: 'Food',
      value: Math.round(pawn.food),
      display: `${Math.round(pawn.food)}%`,
      color: pawn.food >= 35 ? '#71BD88' : pawn.food >= 18 ? '#F1A543' : '#E56358',
      icon: <Utensils className="w-3.5 h-3.5 text-[#71BD88]" />,
    },
    {
      key: 'rest',
      label: 'Rest',
      value: Math.round(pawn.rest),
      display: `${Math.round(pawn.rest)}%`,
      color: pawn.rest >= 30 ? '#65B5CE' : pawn.rest >= 16 ? '#F1A543' : '#E56358',
      icon: <Moon className="w-3.5 h-3.5 text-[#65B5CE]" />,
    },
    {
      key: 'joy',
      label: 'Joy',
      value: Math.round(pawn.joy ?? 75),
      display: `${Math.round(pawn.joy ?? 75)}%`,
      color: (pawn.joy ?? 75) >= 40 ? '#A799D6' : '#F1A543',
      icon: <Smile className="w-3.5 h-3.5 text-[#A799D6]" />,
    },
    {
      key: 'social',
      label: 'Social',
      value: Math.round(pawn.social ?? 75),
      display: `${Math.round(pawn.social ?? 75)}%`,
      color: (pawn.social ?? 75) >= 40 ? '#E8AD55' : '#F1A543',
      icon: <HeartHandshake className="w-3.5 h-3.5 text-[#E8AD55]" />,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0B1114]/82 flex items-center justify-center p-2 sm:p-4 safe-pad pointer-events-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`Character profile for ${pawn.name}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[900px] max-h-[92dvh] flex flex-col rounded-2xl rim-panel-warm overflow-hidden text-[#F1EDE2]">
        {/* Modal Header: Colonist Switcher, Pin Star & Close */}
        <header className="flex items-center justify-between gap-2 px-3 py-2 bg-[#141E22] border-b border-white/10 shrink-0">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handlePrevColonist}
              disabled={!canCycle}
              aria-label="Previous colonist"
              className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl rim-btn-steel disabled:opacity-35 flex items-center justify-center gap-1 text-xs font-semibold transition"
            >
              <ChevronLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Prev</span>
            </button>
            <button
              type="button"
              onClick={handleNextColonist}
              disabled={!canCycle}
              aria-label="Next colonist"
              className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl rim-btn-steel disabled:opacity-35 flex items-center justify-center gap-1 text-xs font-semibold transition"
            >
              <span className="hidden sm:inline">Next</span>
              <ChevronRight className="w-4 h-4" />
            </button>
            {livingColonists.length > 0 && currentIdx >= 0 && (
              <span className="text-xs text-[#AEC0C1] rf-nums font-semibold px-1.5">
                {currentIdx + 1} / {livingColonists.length}
              </span>
            )}
          </div>

          <div className="hidden md:block rim-display text-sm font-bold uppercase tracking-widest text-[#E8AD55]">
            Colonist Dossier
          </div>

          <div className="flex items-center gap-1.5">
            {isAliveColony && (
              <button
                type="button"
                onClick={() => {
                  if (togglePawnPinned(state, pawn.id)) onMutate();
                }}
                aria-label={pawn.pinned ? 'Unpin colonist' : 'Pin colonist'}
                aria-pressed={Boolean(pawn.pinned)}
                title={pawn.pinned ? 'Unpin from HUD' : 'Pin to HUD'}
                className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center transition border ${
                  pawn.pinned
                    ? 'bg-[#E8AD55]/20 border-[#E8AD55]/65 text-[#E8AD55]'
                    : 'rim-btn-steel text-[#AEC0C1]'
                }`}
              >
                <Star className={`w-4 h-4 ${pawn.pinned ? 'fill-[#E8AD55]' : ''}`} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close character profile"
              className="min-h-[44px] min-w-[44px] rounded-xl rim-btn-steel flex items-center justify-center text-[#F1EDE2] transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Hero Banner */}
        <section className="px-3.5 py-3 bg-[#1C282D] flex items-start gap-3.5 shrink-0">
          <div className="shrink-0 rounded-2xl overflow-hidden shadow-md">
            <CharacterPortraitSVG
              pawn={pawn}
              size={88}
              hasHostiles={hasHostiles}
              isRally={isRally}
              memorial={pawn.dead}
            />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="rim-display text-xl sm:text-2xl font-bold text-[#F1EDE2] leading-tight">
                {pawn.name}
              </h2>
              {isMayor && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#E8AD55]/20 border border-[#E8AD55]/60 text-[#E8AD55] text-[11px] font-bold">
                  <Crown className="w-3.5 h-3.5" />
                  Mayor
                </span>
              )}
              {pawn.epithet && (
                <span className="text-xs font-semibold text-[#E8AD55]">
                  &ldquo;{pawn.epithet}&rdquo;
                </span>
              )}
              {pawn.dead && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#B9382F]/30 border border-[#E56358]/60 text-[#F08076] text-[11px] font-bold">
                  <Skull className="w-3.5 h-3.5" />
                  Fallen
                </span>
              )}
            </div>

            <div className="text-xs text-[#AEC0C1] mt-0.5 flex items-center gap-1.5 flex-wrap">
              <span className="rf-nums font-medium">Age {pawn.age ?? 28}</span>
              <span>&middot;</span>
              <span>{pawn.backstory || 'Frontier Settler'}</span>
              <span>&middot;</span>
              <span className="rf-nums">Joined Day {lifeStats.joinedDay}</span>
            </div>

            {/* Trait, Status & Loadout Pills */}
            <div className="flex items-center gap-1.5 flex-wrap mt-2">
              {pawn.trait && (
                <span
                  title={pawn.traitDesc}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                    traitDef?.flaw
                      ? 'bg-[#F1A543]/15 border-[#F1A543]/50 text-[#F1A543]'
                      : 'bg-[#26363B] border-[#E8AD55]/40 text-[#E8AD55]'
                  }`}
                >
                  {traitDef?.flaw ? 'Flaw: ' : ''}
                  {pawn.trait}
                </span>
              )}
              {pawn.secretTrait?.revealed && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#A799D6]/18 border border-[#A799D6]/45 text-[#A799D6]">
                  Secret: {pawn.secretTrait.label}
                </span>
              )}
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#11191C] border border-white/10 text-[#65B5CE]">
                {expressionLabel} &middot;{' '}
                <span className={`text-[#F1EDE2] max-w-[160px] ${journey ? '' : 'truncate'}`}>
                  {journey?.summary ?? pawn.job.label}
                </span>
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#26363B] border border-white/10 text-[#F1EDE2]">
                <Swords className="w-3 h-3 text-[#E8AD55]" />
                {weaponDef.name}
              </span>
              {pawn.hasArmor && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#71BD88]/15 border border-[#71BD88]/45 text-[#71BD88]">
                  <Shield className="w-3 h-3" />
                  Composite Vest
                </span>
              )}
              {pawn.hasBionic && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#65B5CE]/15 border border-[#65B5CE]/45 text-[#65B5CE]">
                  <Cpu className="w-3 h-3" />
                  Bionic Servo
                </span>
              )}
            </div>
          </div>
        </section>

        {/* Adaptive Horizontal Scrollable 7-Tab Bar */}
        <nav
          className="flex items-center gap-1.5 px-3 py-2 bg-[#141E22] border-y border-white/10 overflow-x-auto no-scrollbar shrink-0"
          role="tablist"
          aria-label="Character profile sections"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`relative min-h-[44px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition ${
                  active
                    ? 'rim-btn-brass font-bold'
                    : 'bg-[#26363B] text-[#AEC0C1] hover:text-[#F1EDE2] border border-white/10'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {tab.alert && (
                  <span
                    className={`w-2 h-2 rounded-full ${
                      active ? 'bg-[#B9382F]' : 'bg-[#E56358]'
                    }`}
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-4 bg-[#11191C]">
          {/* ======================== TAB 1: OVERVIEW ======================== */}
          {activeTab === 'overview' && (
            <>
              {/* Needs Bars */}
              <div className="rounded-2xl bg-[#1C282D] border border-white/10 p-3.5">
                <div className="flex items-center justify-between mb-2.5">
                  <h3 className="rim-display text-sm font-bold uppercase tracking-wider text-[#E8AD55]">
                    Vital Needs
                  </h3>
                  <span className="text-[11px] text-[#AEC0C1] rf-nums">
                    Day {state.day} &middot; {String(Math.floor(state.hour)).padStart(2, '0')}:
                    {String(Math.floor((state.hour % 1) * 60)).padStart(2, '0')}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {needItems.map((item) => (
                    <div
                      key={item.key}
                      className="rounded-xl bg-[#11191C]/80 border border-white/10 p-2.5"
                    >
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="flex items-center gap-1.5 text-[#AEC0C1] font-medium">
                          {item.icon}
                          {item.label}
                        </span>
                        <span className="rf-nums font-bold text-[#F1EDE2]">{item.display}</span>
                      </div>
                      <div className="w-full h-2 bg-[#26363B] rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-200"
                          style={{
                            width: `${Math.max(0, Math.min(100, item.value))}%`,
                            backgroundColor: item.color,
                          }}
                        />
                      </div>
                      {item.sub && (
                        <div className="text-[11px] text-[#AEC0C1] rf-nums mt-1">{item.sub}</div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Defining Moment Highlight (strictly from real memories) */}
              {definingMemory && (
                <div className="rounded-2xl bg-gradient-to-br from-[#283438] via-[#1C282D] to-[#131C20] border border-[#E8AD55]/65 p-3.5 shadow-[0_4px_18px_rgba(232,173,85,0.1)]">
                  <div className="flex items-center justify-between gap-2 flex-wrap mb-1.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#E8AD55]/20 border border-[#E8AD55]/55 text-[#E8AD55] text-[11px] font-bold uppercase tracking-wider">
                        <Award className="w-3.5 h-3.5" />
                        Defining Moment
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-[#11191C] border border-white/10 text-[#F1EDE2] text-[11px] font-semibold">
                        {formatMemoryKind(definingMemory.kind)}
                      </span>
                    </div>
                    <span className="text-[11px] font-bold text-[#E8AD55] rf-nums">
                      Day {definingMemory.day}
                    </span>
                  </div>

                  <p className="text-sm text-[#F1EDE2] font-medium leading-snug">
                    {definingMemory.summary}
                  </p>

                  <div className="mt-2.5 flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-[#AEC0C1]">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#11191C]/80 border border-white/10">
                        <MapPin className="w-3 h-3 text-[#E8AD55]" />
                        <span>{definingMemory.place || state.colonyName}</span>
                      </span>
                      {definingMemory.otherName && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#11191C]/80 border border-white/10 text-[#65B5CE] font-semibold">
                          <Users className="w-3 h-3" />
                          <span>With {definingMemory.otherName}</span>
                        </span>
                      )}
                      {definingMemory.eventId && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#26363B] border border-[#E8AD55]/35 text-[#E8AD55] font-semibold rf-nums">
                          <Link2 className="w-3 h-3" />
                          <span>
                            {definingSharedPeers.length > 0
                              ? `Shared Event · ${definingSharedPeers.slice(0, 2).join(', ')}`
                              : `Event ${definingMemory.eventId}`}
                          </span>
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setActiveTab('story')}
                      className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-semibold flex items-center gap-1.5 shrink-0 transition"
                    >
                      <BookOpen className="w-3.5 h-3.5 text-[#E8AD55]" />
                      <span>Life Story</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Impairment Summary */}
              <div className="rounded-2xl bg-[#1C282D] border border-white/10 p-3.5">
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <h3 className="rim-display text-sm font-bold uppercase tracking-wider text-[#E8AD55]">
                    Physical Capacity
                  </h3>
                  <span className="text-[11px] text-[#AEC0C1]">
                    {impairment.woundedParts.length === 0
                      ? 'All limbs operational'
                      : `${impairment.woundedParts.length} impaired limb${impairment.woundedParts.length > 1 ? 's' : ''}`}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: 'Movement', pct: Math.round(impairment.moveMult * 100) },
                    { label: 'Work Speed', pct: Math.round(impairment.workMult * 100) },
                    { label: 'Accuracy', pct: Math.round(impairment.accuracyMult * 100) },
                  ].map((stat) => {
                    const color =
                      stat.pct >= 95 ? '#71BD88' : stat.pct >= 75 ? '#F1A543' : '#F08076';
                    return (
                      <div
                        key={stat.label}
                        className="rounded-xl bg-[#26363B]/75 border border-white/10 p-2.5 text-center"
                      >
                        <div className="text-[11px] text-[#AEC0C1] font-medium">{stat.label}</div>
                        <div
                          className="rim-display text-xl font-bold rf-nums mt-0.5"
                          style={{ color }}
                        >
                          {stat.pct}%
                        </div>
                      </div>
                    );
                  })}
                </div>
                {pawn.traitDesc && (
                  <div className="mt-2.5 text-xs text-[#AEC0C1] bg-[#11191C]/70 rounded-xl px-3 py-2 border border-white/5">
                    <span className="font-semibold text-[#E8AD55]">{pawn.trait}:</span>{' '}
                    {pawn.traitDesc}
                  </div>
                )}
              </div>

              {/* Quick Actions */}
              <div className="rounded-2xl bg-[#1C282D] border border-white/10 p-3.5">
                <h3 className="rim-display text-sm font-bold uppercase tracking-wider text-[#E8AD55] mb-2.5">
                  Quick Actions
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={Boolean(journey && (journey.isScout || !onOpenWorld))}
                    onClick={() => {
                      if (journey) onOpenWorld?.();
                      else onLocate(pawn.x, pawn.y);
                      onClose();
                    }}
                    className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-semibold flex items-center justify-center gap-1.5 transition disabled:opacity-40"
                  >
                    <MapPin className="w-4 h-4 text-[#E8AD55]" />
                    <span>{journey ? journey.isScout ? 'Scouting' : 'World Map' : 'Locate on Map'}</span>
                  </button>

                  {isAliveColony && (
                    <button
                      type="button"
                      onClick={() => {
                        toggleDraft(state, pawn.id);
                        onMutate();
                      }}
                      disabled={pawn.downed || Boolean(pawn.awayOnExpeditionId)}
                      className={`min-h-[44px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition disabled:opacity-40 ${
                        pawn.drafted
                          ? 'bg-[#65B5CE] text-[#11191C] border border-[#9CD5E8]'
                          : 'rim-btn-steel'
                      }`}
                    >
                      <Crosshair className="w-4 h-4" />
                      <span>{pawn.drafted ? 'Undraft' : 'Draft for Combat'}</span>
                    </button>
                  )}

                  {isAliveColony && pawn.downed && !journey && (
                    <button
                      type="button"
                      onClick={() => {
                        if (commandRescuePawn(state, pawn.id)) onMutate();
                      }}
                      className="min-h-[44px] px-3 rounded-xl bg-[#71BD88]/20 border border-[#71BD88]/60 text-[#71BD88] hover:bg-[#71BD88]/30 text-xs font-bold flex items-center justify-center gap-1.5 transition"
                    >
                      <HeartPulse className="w-4 h-4" />
                      <span>Prioritize Rescue</span>
                    </button>
                  )}

                  {needsMedical && !journey && (
                    <button
                      type="button"
                      onClick={handleApplyMedkit}
                      disabled={medkitDisabled}
                      title={medkitReason}
                      className="min-h-[44px] px-3 rounded-xl bg-[#71BD88]/15 border border-[#71BD88]/50 text-[#F1EDE2] hover:bg-[#71BD88]/25 disabled:opacity-45 disabled:cursor-not-allowed text-xs font-bold flex flex-col items-center justify-center leading-tight transition"
                    >
                      <span>Field Medkit (1 Med)</span>
                      {isHardPaused && (
                        <span className="text-[11px] font-medium text-[#F1A543]">Unpause first</span>
                      )}
                      {!isHardPaused && medkitCooldownLeft > 0 && pawn.bleeding <= 0 && (
                        <span className="text-[11px] font-medium text-[#AEC0C1] rf-nums">
                          Ready in {medkitCooldownLeft}s
                        </span>
                      )}
                    </button>
                  )}

                  {isAliveColony && !pawn.hasBionic && bionicTechUnlocked && (
                    <button
                      type="button"
                      onClick={() => {
                        if (installBionicUpgrade(state, pawn.id)) onMutate();
                      }}
                      disabled={!canInstallBionic}
                      className="col-span-2 sm:col-span-3 min-h-[44px] px-3 py-2 rounded-xl bg-[#65B5CE]/15 border border-[#65B5CE]/55 text-[#F1EDE2] hover:bg-[#65B5CE]/25 disabled:opacity-45 text-xs font-bold flex flex-wrap items-center justify-between gap-2 transition"
                    >
                      <span className="flex items-center gap-1.5">
                        <Cpu className="w-4 h-4 text-[#65B5CE]" />
                        <span>Install Bionic Servo-Arm (+30% Speed/Work, +25 HP)</span>
                      </span>
                      <ResourceCostPills
                        cost={{ steel: 40, medicine: 2 }}
                        available={state.resources}
                        compact
                      />
                    </button>
                  )}
                </div>
              </div>

              {/* Life Accomplishments Strip */}
              <div className="rounded-2xl bg-[#1C282D] border border-white/10 p-3.5">
                <h3 className="rim-display text-sm font-bold uppercase tracking-wider text-[#E8AD55] mb-2.5">
                  Life Accomplishments
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {[
                    { label: 'Built', value: lifeStats.structuresBuilt },
                    { label: 'Meals Cooked', value: lifeStats.mealsCooked },
                    { label: 'Raiders Downed', value: lifeStats.raidersDowned },
                    { label: 'Allies Rescued', value: lifeStats.alliesRescued },
                    { label: 'Tended', value: lifeStats.patientsTended },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="rounded-xl bg-[#11191C]/80 border border-white/10 px-2.5 py-2 text-center"
                    >
                      <div className="rim-display text-xl font-bold text-[#F1EDE2] rf-nums">
                        {item.value}
                      </div>
                      <div className="text-[11px] text-[#AEC0C1] font-medium mt-0.5">
                        {item.label}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* ======================== TAB 2: HEALTH ======================== */}
          {activeTab === 'health' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start">
                {/* Interactive Body Map */}
                <div className="rounded-2xl bg-[#1C282D] border border-white/10 p-3">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="rim-display text-sm font-bold uppercase tracking-wider text-[#E8AD55]">
                      Anatomical Scan
                    </h3>
                    <span className="text-[11px] text-[#AEC0C1]">Tap any limb</span>
                  </div>
                  <HealthBodyMapSVG
                    pawn={pawn}
                    selectedPart={selectedPart}
                    onSelectPart={setSelectedPart}
                  />
                </div>

                {/* Detailed Limb Card */}
                <div className="space-y-3">
                  <div className="rounded-2xl bg-[#1C282D] border border-white/10 p-3.5">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <h3 className="rim-display text-lg font-bold text-[#F1EDE2]">
                        {BODY_PART_NAMES[selectedPart].full}
                      </h3>
                      <span
                        className="px-2 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wide border"
                        style={{
                          color: BODY_PART_STATUS_COLORS[selectedDerived.status],
                          borderColor: `${BODY_PART_STATUS_COLORS[selectedDerived.status]}77`,
                          backgroundColor: `${BODY_PART_STATUS_COLORS[selectedDerived.status]}22`,
                        }}
                      >
                        {selectedLivePart?.status === 'critical'
                          ? 'Critical'
                          : BODY_PART_STATUS_LABELS[selectedDerived.status]}
                      </span>
                    </div>

                    {/* Limb HP bar */}
                    {(() => {
                      const hp = selectedLivePart ? Math.ceil(selectedLivePart.hp) : selectedDerived.hpPercent ?? 100;
                      const maxHp = selectedLivePart ? selectedLivePart.maxHp : 100;
                      const pct = Math.max(0, Math.min(100, (hp / Math.max(1, maxHp)) * 100));
                      const barColor = BODY_PART_STATUS_COLORS[selectedDerived.status];
                      return (
                        <div className="mb-3">
                          <div className="flex items-center justify-between text-xs mb-1">
                            <span className="text-[#AEC0C1]">Limb Integrity</span>
                            <span className="rf-nums font-bold text-[#F1EDE2]">
                              {hp} / {maxHp} HP ({Math.round(pct)}%)
                            </span>
                          </div>
                          <div className="w-full h-2 bg-[#26363B] rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-200"
                              style={{ width: `${pct}%`, backgroundColor: barColor }}
                            />
                          </div>
                        </div>
                      );
                    })()}

                    <dl className="space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2 py-1 border-b border-white/5">
                        <dt className="text-[#AEC0C1]">Condition</dt>
                        <dd className="font-semibold text-[#F1EDE2] text-right">
                          {selectedLivePart?.injuryLabel ||
                            selectedDerived.label ||
                            'Intact & Functional'}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-2 py-1 border-b border-white/5">
                        <dt className="text-[#AEC0C1]">Bleeding</dt>
                        <dd
                          className={`font-semibold rf-nums ${
                            (selectedLivePart?.bleeding ?? 0) > 0.02 || selectedDerived.bleeding
                              ? 'text-[#F08076]'
                              : 'text-[#71BD88]'
                          }`}
                        >
                          {(selectedLivePart?.bleeding ?? 0) > 0.02
                            ? `Active (${Math.round((selectedLivePart?.bleeding ?? 0) * 100)}% rate)`
                            : selectedDerived.bleeding
                              ? 'Active Bleeding'
                              : 'None'}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-2 py-1 border-b border-white/5">
                        <dt className="text-[#AEC0C1]">Treatment</dt>
                        <dd className="font-semibold text-[#F1EDE2]">
                          {selectedLivePart?.status === 'healthy'
                            ? 'Not required'
                            : selectedLivePart?.treated
                              ? `Treated${selectedLivePart.treatedBy ? ` by ${selectedLivePart.treatedBy}` : ''}`
                              : 'Untreated — needs doctor or medkit'}
                        </dd>
                      </div>
                      {selectedLivePart?.infected && (
                        <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#B9382F]/25 border border-[#E56358]/55 text-[#F08076] text-[11px] font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>Wound infection detected — prioritize medical rest.</span>
                        </div>
                      )}
                    </dl>

                    <div className="mt-3 rounded-xl bg-[#11191C]/80 border border-white/5 p-2.5 text-[11px] text-[#AEC0C1]">
                      <span className="font-semibold text-[#F1EDE2]">Impairment Impact: </span>
                      {getLimbImpactSummary(selectedPart, pawn)}
                    </div>
                  </div>

                  {/* Illness Immunity Bar if Sick */}
                  {pawn.illness && (
                    <div className="rounded-2xl bg-[#1C282D] border border-[#E56358]/45 p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h4 className="rim-display text-sm font-bold text-[#F08076] uppercase tracking-wider">
                          Active Illness: {pawn.illness.name}
                        </h4>
                      </div>
                      <div>
                        <div className="flex justify-between text-[11px] mb-1">
                          <span className="text-[#F08076] font-semibold">Severity</span>
                          <span className="rf-nums font-bold text-[#F1EDE2]">
                            {Math.round(pawn.illness.severity * 100)}%
                          </span>
                        </div>
                        <div className="w-full h-2 bg-[#26363B] rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#E56358]"
                            style={{ width: `${Math.min(100, Math.round(pawn.illness.severity * 100))}%` }}
                          />
                        </div>
                      </div>
                      <div>
                        <div className="flex justify-between text-[11px] mb-1">
                          <span className="text-[#71BD88] font-semibold">Immunity</span>
                          <span className="rf-nums font-bold text-[#F1EDE2]">
                            {Math.round(pawn.illness.immunity * 100)}%
                          </span>
                        </div>
                        <div className="w-full h-2 bg-[#26363B] rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#71BD88]"
                            style={{ width: `${Math.min(100, Math.round(pawn.illness.immunity * 100))}%` }}
                          />
                        </div>
                      </div>
                      <p className="text-[11px] text-[#AEC0C1]">
                        Rest in a Med Bed and regular doctor tending boost immunity to 100% faster.
                      </p>
                    </div>
                  )}

                  {/* Scars List */}
                  <div className="rounded-2xl bg-[#1C282D] border border-white/10 p-3.5">
                    <h4 className="rim-display text-sm font-bold uppercase tracking-wider text-[#E8AD55] mb-2">
                      Scars &amp; History
                    </h4>
                    {allScars.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {allScars.map((scar, idx) => (
                          <span
                            key={`${scar}_${idx}`}
                            className="px-2 py-1 rounded-lg bg-[#26363B] border border-white/10 text-[11px] text-[#F1EDE2] font-medium"
                          >
                            {scar}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-[#AEC0C1]">No permanent scars recorded.</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Medical Action Buttons */}
              {isAliveColony && !journey && (
                <div className="rounded-2xl bg-[#1C282D] border border-white/10 p-3.5 space-y-2">
                  <div className="flex flex-wrap gap-2">
                    {pawn.downed && (
                      <button
                        type="button"
                        onClick={() => {
                          if (commandRescuePawn(state, pawn.id)) onMutate();
                        }}
                        className="flex-1 min-w-[160px] min-h-[44px] px-4 rounded-xl bg-[#71BD88] text-[#11191C] hover:brightness-105 text-xs font-bold flex items-center justify-center gap-1.5 transition"
                      >
                        <HeartPulse className="w-4 h-4" />
                        <span>Prioritize Rescue</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleApplyMedkit}
                      disabled={medkitDisabled}
                      title={medkitReason}
                      className="flex-1 min-w-[180px] min-h-[44px] px-4 rounded-xl rim-btn-brass disabled:opacity-45 disabled:cursor-not-allowed text-xs font-bold flex items-center justify-center gap-1.5 transition"
                    >
                      <HeartPulse className="w-4 h-4" />
                      <span>
                        Apply Field Medkit (1 Med &middot; Stock: {Math.floor(state.resources.medicine)})
                      </span>
                    </button>
                  </div>
                  <p className="text-[11px] text-[#AEC0C1]">{medkitReason}</p>
                </div>
              )}
            </>
          )}

          {/* ======================== TAB 3: SKILLS & WORK ======================== */}
          {activeTab === 'skills' && (
            <>
              {/* Top Specialization Highlight */}
              <div className="rounded-2xl bg-[#1C282D] border border-[#E8AD55]/40 p-3.5 flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-[#E8AD55]/18 border border-[#E8AD55]/50 flex items-center justify-center text-[#E8AD55]">
                    <Award className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-[#AEC0C1] font-semibold">
                      Top Specialization
                    </div>
                    <div className="rim-display text-lg font-bold text-[#E8AD55]">
                      {specialization.title}
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs font-bold text-[#F1EDE2] rf-nums">
                    {specialization.skillLabel} Lv. {specialization.level} / 18
                  </div>
                  <div className="text-[11px] text-[#AEC0C1]">
                    Passions boost learning up to 2.1x XP
                  </div>
                </div>
              </div>

              {/* All 8 Skills */}
              <div className="rounded-2xl bg-[#1C282D] border border-white/10 p-3.5">
                <h3 className="rim-display text-sm font-bold uppercase tracking-wider text-[#E8AD55] mb-3">
                  Skills &amp; Passions
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {ALL_SKILLS.map((sk) => {
                    const lv = pawn.skills[sk.key] ?? 0;
                    const passion = pawn.passions?.[sk.key] ?? 0;
                    const pct = Math.max(0, Math.min(100, (lv / 18) * 100));
                    const isTop = sk.label === specialization.skillLabel;
                    return (
                      <div
                        key={sk.key}
                        className={`rounded-xl p-2.5 border ${
                          isTop
                            ? 'bg-[#26363B] border-[#E8AD55]/55'
                            : 'bg-[#11191C]/80 border-white/10'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-xs font-semibold text-[#F1EDE2] truncate">
                              {sk.label}
                            </span>
                            {passion === 2 && (
                              <span
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#E8AD55]/20 text-[#E8AD55] text-[11px] font-bold"
                                title="Burning Passion (2.1x XP gain)"
                              >
                                <Flame className="w-3 h-3 fill-[#E8AD55]" />
                                <Flame className="w-3 h-3 fill-[#E8AD55] -ml-1" />
                                <span>Burning</span>
                              </span>
                            )}
                            {passion === 1 && (
                              <span
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#F1A543]/15 text-[#F1A543] text-[11px] font-semibold"
                                title="Interested (1.45x XP gain)"
                              >
                                <Flame className="w-3 h-3" />
                                <span>Interested</span>
                              </span>
                            )}
                          </div>
                          <span className="rf-nums text-xs font-bold text-[#F1EDE2] shrink-0">
                            {lv} / 18
                          </span>
                        </div>
                        <div className="w-full h-2 bg-[#26363B] rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-200"
                            style={{
                              width: `${pct}%`,
                              backgroundColor:
                                passion === 2
                                  ? '#E8AD55'
                                  : lv >= 10
                                    ? '#71BD88'
                                    : '#65B5CE',
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Work Priority 1-4 / Off Matrix */}
              {isAliveColony && (
                <div className="rounded-2xl bg-[#1C282D] border border-white/10 p-3.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap mb-2.5">
                    <h3 className="rim-display text-sm font-bold uppercase tracking-wider text-[#E8AD55]">
                      Work Priorities
                    </h3>
                    <span className="text-[11px] text-[#AEC0C1]">
                      1 = Top Priority &middot; 4 = Low &middot; Off = Disabled
                    </span>
                  </div>
                  <div className="space-y-2">
                    {ALL_ROLES.map((role) => {
                      const meta = ROLE_LABELS[role];
                      const currentPrio = getRolePriority(pawn, role) as 0 | 1 | 2 | 3 | 4;
                      const skKey = ROLE_SKILL_MAP[role];
                      const skLv = skKey ? pawn.skills[skKey] : null;
                      return (
                        <div
                          key={role}
                          className="rounded-xl bg-[#11191C]/80 border border-white/10 p-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div className="flex items-center justify-between sm:justify-start gap-2 min-w-[130px]">
                            <span className="flex items-center gap-2 text-xs font-bold text-[#F1EDE2]">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: meta.color }}
                              />
                              {meta.label}
                            </span>
                            {skLv !== null && (
                              <span className="text-[11px] text-[#AEC0C1] rf-nums">
                                Lv.{skLv}
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-5 gap-1.5 sm:w-[270px]">
                            {([1, 2, 3, 4, 0] as const).map((prio) => {
                              const selected = currentPrio === prio;
                              const activeStyle =
                                prio === 1
                                  ? 'bg-[#E8AD55] text-[#11191C] border-[#F8D49A]'
                                  : prio === 2
                                    ? 'bg-[#71BD88] text-[#11191C] border-[#9BD8AE]'
                                    : prio === 3
                                      ? 'bg-[#65B5CE] text-[#11191C] border-[#9CD5E8]'
                                      : prio === 4
                                        ? 'bg-[#A799D6] text-[#11191C] border-[#C9BFEA]'
                                        : 'bg-[#B9382F]/35 text-[#F08076] border-[#E56358]/60';
                              return (
                                <button
                                  key={prio}
                                  type="button"
                                  aria-pressed={selected}
                                  onClick={() => {
                                    if (setPawnPriority(state, pawn.id, role, prio)) {
                                      onMutate();
                                    }
                                  }}
                                  className={`min-h-[44px] rounded-lg text-xs font-bold border transition rf-nums ${
                                    selected
                                      ? activeStyle
                                      : 'bg-[#26363B]/70 text-[#AEC0C1] border-white/10 hover:text-[#F1EDE2]'
                                  }`}
                                >
                                  {prio === 0 ? 'Off' : prio}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Shift Schedule Selector */}
              {isAliveColony && (
                <div className="rounded-2xl bg-[#1C282D] border border-white/10 p-3.5">
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <h3 className="rim-display text-sm font-bold uppercase tracking-wider text-[#E8AD55]">
                      Shift Schedule
                    </h3>
                    <span className="text-[11px] text-[#AEC0C1] flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      Active:{' '}
                      {SCHEDULE_OPTIONS.find(
                        (s) =>
                          s.id ===
                          (pawn.schedule ??
                            (pawn.trait === 'Night Owl' ? 'night_owl' : 'standard'))
                      )?.label ?? 'Standard'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {SCHEDULE_OPTIONS.map((opt) => {
                      const activeSched =
                        pawn.schedule ?? (pawn.trait === 'Night Owl' ? 'night_owl' : 'standard');
                      const selected = activeSched === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => {
                            if (setPawnSchedule(state, pawn.id, opt.id)) {
                              onMutate();
                            }
                          }}
                          className={`min-h-[44px] text-left p-3 rounded-xl border transition ${
                            selected
                              ? 'bg-[#26363B] border-[#E8AD55] shadow-md'
                              : 'bg-[#11191C]/80 border-white/10 hover:border-white/25'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-xs font-bold ${
                                selected ? 'text-[#E8AD55]' : 'text-[#F1EDE2]'
                              }`}
                            >
                              {opt.label}
                            </span>
                            <span className="text-[11px] text-[#65B5CE] rf-nums font-medium">
                              {opt.hours}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#AEC0C1] mt-1 leading-snug">{opt.desc}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}

          {/* ======================== TAB 4: GEAR ======================== */}
          {activeTab === 'gear' && (
            <>
              {/* Current Loadout Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {/* Primary Weapon */}
                <div className="rounded-2xl bg-[#1C282D] border border-white/10 p-3 flex flex-col justify-between">
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-[#AEC0C1] font-semibold">
                      Primary Weapon
                    </div>
                    <div className="rim-display text-lg font-bold text-[#E8AD55] mt-0.5">
                      {weaponDef.name}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px] rf-nums text-[#AEC0C1]">
                      <span>DMG {weaponDef.damage}</span>
                      <span>&middot;</span>
                      <span>RNG {weaponDef.range}</span>
                      <span>&middot;</span>
                      <span>ACC {Math.round(weaponDef.accuracy * 100)}%</span>
                    </div>
                  </div>
                  {isAliveColony && pawn.weapon !== 'fists' && (
                    <button
                      type="button"
                      onClick={() => {
                        if (equipColonistWeapon(state, pawn.id, 'fists')) onMutate();
                      }}
                      className="mt-2.5 min-h-[44px] w-full rounded-xl rim-btn-steel text-xs font-semibold transition"
                    >
                      Unequip to Armory (Fists)
                    </button>
                  )}
                </div>

                {/* Composite Vest */}
                <div className="rounded-2xl bg-[#1C282D] border border-white/10 p-3 flex flex-col justify-between">
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-[#AEC0C1] font-semibold">
                      Body Armor
                    </div>
                    <div
                      className={`rim-display text-lg font-bold mt-0.5 ${
                        pawn.hasArmor ? 'text-[#71BD88]' : 'text-[#F1EDE2]'
                      }`}
                    >
                      {pawn.hasArmor ? 'Composite Vest' : 'Unarmored'}
                    </div>
                    <p className="text-[11px] text-[#AEC0C1] mt-1">
                      {pawn.hasArmor
                        ? '-35% incoming combat damage.'
                        : armoryUnlocked
                          ? 'Forge a vest to cut incoming damage by 35%.'
                          : 'Requires Composite Armory technology.'}
                    </p>
                  </div>
                  {isAliveColony && !pawn.hasArmor && (
                    <div className="mt-2.5">
                      {armoryUnlocked ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (craftFlakArmor(state, pawn.id)) onMutate();
                          }}
                          disabled={!canCraftVest}
                          className="min-h-[44px] w-full px-2.5 py-1.5 rounded-xl rim-btn-brass disabled:opacity-40 text-xs font-bold flex items-center justify-between gap-2 transition"
                        >
                          <span>Forge Vest</span>
                          <ResourceCostPills
                            cost={{ steel: 15 }}
                            available={state.resources}
                            compact
                          />
                        </button>
                      ) : (
                        <div className="min-h-[44px] px-2.5 rounded-xl bg-[#11191C]/80 border border-white/10 text-[11px] text-[#AEC0C1] flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5 text-[#F1A543] shrink-0" />
                          <span>Requires Composite Armory</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Bionic Augmentation */}
                <div className="rounded-2xl bg-[#1C282D] border border-white/10 p-3 flex flex-col justify-between">
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-[#AEC0C1] font-semibold">
                      Augmentation
                    </div>
                    <div
                      className={`rim-display text-lg font-bold mt-0.5 ${
                        pawn.hasBionic ? 'text-[#65B5CE]' : 'text-[#F1EDE2]'
                      }`}
                    >
                      {pawn.hasBionic ? 'Bionic Servo-Arm' : 'None Installed'}
                    </div>
                    <p className="text-[11px] text-[#AEC0C1] mt-1">
                      {pawn.hasBionic
                        ? '+30% movement & work speed, +25 Max HP.'
                        : bionicTechUnlocked
                          ? 'Enhances speed, work output & max HP.'
                          : 'Requires Field Medicine or Composite Armory.'}
                    </p>
                  </div>
                  {isAliveColony && !pawn.hasBionic && (
                    <div className="mt-2.5">
                      {bionicTechUnlocked ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (installBionicUpgrade(state, pawn.id)) onMutate();
                          }}
                          disabled={!canInstallBionic}
                          className="min-h-[44px] w-full px-2.5 py-1.5 rounded-xl bg-[#65B5CE]/20 border border-[#65B5CE]/60 text-[#F1EDE2] hover:bg-[#65B5CE]/30 disabled:opacity-40 text-xs font-bold flex items-center justify-between gap-2 transition"
                        >
                          <span>Install</span>
                          <ResourceCostPills
                            cost={{ steel: 40, medicine: 2 }}
                            available={state.resources}
                            compact
                          />
                        </button>
                      ) : (
                        <div className="min-h-[44px] px-2.5 rounded-xl bg-[#11191C]/80 border border-white/10 text-[11px] text-[#AEC0C1] flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5 text-[#F1A543] shrink-0" />
                          <span>Tech Locked</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Colony Armory (Owned Stock ONLY — P0-03 zero free weapon exploit) */}
              <div className="rounded-2xl bg-[#1C282D] border border-white/10 p-3.5">
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <h3 className="rim-display text-sm font-bold uppercase tracking-wider text-[#E8AD55]">
                    Colony Armory (Owned Stock)
                  </h3>
                  <span className="text-[11px] text-[#AEC0C1]">
                    Swapping returns previous weapon to armory
                  </span>
                </div>

                {ownedStashWeapons.length === 0 ? (
                  <div className="rounded-xl bg-[#11191C]/75 border border-white/10 p-3 text-xs text-[#AEC0C1]">
                    No spare weapons stored in the Colony Armory. Salvage gear from raids or forge a
                    new weapon below.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {ownedStashWeapons.map((w) => {
                      const def = WEAPONS[w];
                      const count = state.weaponStash?.[w] ?? 0;
                      const isEquipped = pawn.weapon === w;
                      return (
                        <div
                          key={w}
                          className="rounded-xl bg-[#11191C]/80 border border-white/10 p-2.5 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-bold text-[#F1EDE2]">{def.name}</span>
                              <span className="px-1.5 py-0.5 rounded bg-[#26363B] text-[#71BD88] text-[11px] font-bold rf-nums">
                                x{count} Owned
                              </span>
                              <span className="text-[11px] text-[#AEC0C1]">
                                {def.melee ? 'Melee' : 'Ranged'}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#AEC0C1] rf-nums mt-0.5">
                              DMG {def.damage} &middot; Range {def.range} &middot; Cooldown{' '}
                              {def.cooldown}s &middot; Acc {Math.round(def.accuracy * 100)}%
                            </div>
                          </div>
                          {isAliveColony && (
                            <button
                              type="button"
                              disabled={isEquipped}
                              onClick={() => {
                                if (equipColonistWeapon(state, pawn.id, w)) onMutate();
                              }}
                              className="min-h-[44px] px-3.5 rounded-xl rim-btn-brass disabled:opacity-45 text-xs font-bold shrink-0 transition"
                            >
                              {isEquipped ? 'Equipped' : 'Equip'}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {isAliveColony && pawn.weapon !== 'fists' && (
                  <div className="mt-2 pt-2 border-t border-white/10 flex items-center justify-between gap-2">
                    <span className="text-xs text-[#AEC0C1]">
                      Unarmed fallback: <strong className="text-[#F1EDE2]">Fists</strong> (DMG 7)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (equipColonistWeapon(state, pawn.id, 'fists')) onMutate();
                      }}
                      className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-semibold transition"
                    >
                      Unequip Weapon
                    </button>
                  </div>
                )}
              </div>

              {/* Craft & Forge */}
              <div className="rounded-2xl bg-[#1C282D] border border-white/10 p-3.5">
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <h3 className="rim-display text-sm font-bold uppercase tracking-wider text-[#E8AD55] flex items-center gap-1.5">
                    <Hammer className="w-4 h-4" />
                    Craft &amp; Forge Weapons
                  </h3>
                  <span className="text-[11px] text-[#AEC0C1]">
                    Forged weapons enter Armory or equip immediately
                  </span>
                </div>

                <div className="space-y-2">
                  {CRAFTABLE_WEAPONS.map((w) => {
                    const def = WEAPONS[w];
                    const techLocked = Boolean(
                      def.requiresTech && !state.research.unlocked[def.requiresTech]
                    );
                    const reqTechName = def.requiresTech
                      ? TECH_TREE.find((t) => t.id === def.requiresTech)?.name ?? def.requiresTech
                      : null;
                    const affordable = def.craftCost ? canAfford(state, def.craftCost) : false;
                    const canForge = !techLocked && affordable;
                    const stockCount = state.weaponStash?.[w] ?? 0;

                    return (
                      <div
                        key={w}
                        className={`rounded-xl border p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                          techLocked
                            ? 'bg-[#11191C]/50 border-white/5 opacity-80'
                            : 'bg-[#11191C]/85 border-white/10'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold text-[#F1EDE2]">{def.name}</span>
                            <span className="text-[11px] text-[#AEC0C1]">
                              {def.melee ? 'Melee' : 'Ranged'}
                            </span>
                            {stockCount > 0 && (
                              <span className="text-[11px] text-[#71BD88] rf-nums font-semibold">
                                ({stockCount} in Armory)
                              </span>
                            )}
                            {techLocked && reqTechName && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#F1A543]/15 border border-[#F1A543]/45 text-[#F1A543] text-[11px] font-semibold">
                                <Lock className="w-3 h-3" />
                                Requires {reqTechName}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#AEC0C1] rf-nums mt-0.5">
                            DMG {def.damage} &middot; Range {def.range} &middot; Cooldown{' '}
                            {def.cooldown}s &middot; Acc {Math.round(def.accuracy * 100)}%
                          </div>
                          {def.craftCost && (
                            <div className="mt-1.5">
                              <ResourceCostPills
                                cost={def.craftCost}
                                available={state.resources}
                                compact
                              />
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {isAliveColony && (
                            <button
                              type="button"
                              disabled={!canForge}
                              onClick={() => {
                                if (craftWeapon(state, w, pawn.id)) onMutate();
                              }}
                              className="min-h-[44px] px-3 rounded-xl rim-btn-brass disabled:opacity-35 disabled:cursor-not-allowed text-xs font-bold transition"
                            >
                              Forge &amp; Equip
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={!canForge}
                            onClick={() => {
                              if (craftWeapon(state, w)) onMutate();
                            }}
                            className="min-h-[44px] px-3 rounded-xl rim-btn-steel disabled:opacity-35 disabled:cursor-not-allowed text-xs font-semibold transition"
                          >
                            + Armory
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {/* ======================== TAB 5: SOCIAL ======================== */}
          {activeTab === 'social' && (
            <>
              {/* View Toggle + Special Bonds */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3 className="rim-display text-sm font-bold uppercase tracking-wider text-[#E8AD55]">
                  Colony Relationships ({socialBonds.length})
                </h3>
                <div className="inline-flex rounded-xl bg-[#1C282D] border border-white/10 p-1 gap-1">
                  <button
                    type="button"
                    onClick={() => setSocialView('list')}
                    className={`min-h-[44px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                      socialView === 'list'
                        ? 'rim-btn-brass font-bold'
                        : 'text-[#AEC0C1] hover:text-[#F1EDE2]'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>List View</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSocialView('graph')}
                    className={`min-h-[44px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                      socialView === 'graph'
                        ? 'rim-btn-brass font-bold'
                        : 'text-[#AEC0C1] hover:text-[#F1EDE2]'
                    }`}
                  >
                    <Network className="w-3.5 h-3.5" />
                    <span>Relation Graph</span>
                  </button>
                </div>
              </div>

              {/* Owed Life & Bonded Pet Highlights */}
              {(owedLifePawn || bondedPet) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {owedLifePawn && (
                    <div className="rounded-2xl bg-[#1C282D] border border-[#E8AD55]/55 p-3 flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <CharacterPortraitSVG
                          pawn={owedLifePawn}
                          size={40}
                          memorial={owedLifePawn.dead}
                        />
                        <div className="min-w-0">
                          <span className="inline-block px-1.5 py-0.5 rounded bg-[#E8AD55]/20 text-[#E8AD55] text-[11px] font-bold">
                            Owed Life
                          </span>
                          <div className="text-xs font-bold text-[#F1EDE2] truncate mt-0.5">
                            Owes life to {owedLifePawn.name}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSelectPawn(owedLifePawn.id)}
                        className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-semibold shrink-0"
                      >
                        View
                      </button>
                    </div>
                  )}

                  {bondedPet && (
                    <div className="rounded-2xl bg-[#1C282D] border border-[#71BD88]/40 p-3 flex items-center gap-2.5">
                      <CharacterPortraitSVG pawn={bondedPet} size={40} />
                      <div className="min-w-0">
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#71BD88]/18 text-[#71BD88] text-[11px] font-bold">
                          <PawPrint className="w-3 h-3" />
                          {pawn.bondedPetId === bondedPet.id ? 'Bonded Pet' : 'Colony Companion'}
                        </span>
                        <div className="text-xs font-bold text-[#F1EDE2] mt-0.5">
                          {bondedPet.name}
                        </div>
                        <div className="text-[11px] text-[#AEC0C1]">
                          Lifts colony spirits &amp; nuzzles friends
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Social List View (Default) */}
              {socialView === 'list' ? (
                socialBonds.length === 0 ? (
                  <div className="rounded-2xl bg-[#1C282D] border border-white/10 p-4 text-xs text-[#AEC0C1]">
                    No other colonists recorded yet. New survivors and hearth chats will forge bonds
                    here.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {socialBonds.map(({ other, edge }) => {
                      const tag = formatRelationTag(edge.status);
                      const isOwedLife = pawn.owedLifeTo === other.id;
                      const theyOweMe = other.owedLifeTo === pawn.id;
                      const sharedMemories = (pawn.memories ?? [])
                        .filter((m) => m.otherId === other.id)
                        .slice(0, 2);
                      const opinionSign = edge.opinion > 0 ? `+${edge.opinion}` : `${edge.opinion}`;
                      const opinionPct = Math.round(((edge.opinion + 100) / 200) * 100);
                      const opinionColor =
                        edge.opinion >= 30
                          ? '#71BD88'
                          : edge.opinion <= -20
                            ? '#E56358'
                            : '#65B5CE';

                      return (
                        <div
                          key={other.id}
                          className="rounded-2xl bg-[#1C282D] border border-white/10 p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2.5">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <CharacterPortraitSVG
                                pawn={other}
                                size={36}
                                memorial={other.dead}
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-sm font-bold text-[#F1EDE2] truncate">
                                    {other.name}
                                  </span>
                                  <span
                                    className="px-2 py-0.5 rounded-md text-[11px] font-bold"
                                    style={{ color: tag.color, backgroundColor: tag.bg }}
                                  >
                                    {tag.label}
                                  </span>
                                  {isOwedLife && (
                                    <span className="px-1.5 py-0.5 rounded bg-[#E8AD55]/20 border border-[#E8AD55]/55 text-[#E8AD55] text-[11px] font-bold">
                                      Owed Life
                                    </span>
                                  )}
                                  {theyOweMe && (
                                    <span className="px-1.5 py-0.5 rounded bg-[#71BD88]/18 border border-[#71BD88]/45 text-[#71BD88] text-[11px] font-bold">
                                      Saved by {pawn.name}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-2 mt-1">
                                  <span
                                    className="text-xs font-bold rf-nums"
                                    style={{ color: opinionColor }}
                                  >
                                    Opinion {opinionSign}
                                  </span>
                                  <div className="w-24 h-1.5 bg-[#26363B] rounded-full overflow-hidden">
                                    <div
                                      className="h-full rounded-full"
                                      style={{
                                        width: `${opinionPct}%`,
                                        backgroundColor: opinionColor,
                                      }}
                                    />
                                  </div>
                                  {edge.sharedEvents > 0 && (
                                    <span className="text-[11px] text-[#AEC0C1] rf-nums">
                                      {edge.sharedEvents} event{edge.sharedEvents > 1 ? 's' : ''}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => onSelectPawn(other.id)}
                              className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-semibold shrink-0 transition"
                            >
                              View Profile
                            </button>
                          </div>

                          {sharedMemories.length > 0 && (
                            <div className="pt-2 border-t border-white/5 space-y-1">
                              {sharedMemories.map((mem) => (
                                <div
                                  key={mem.id}
                                  className="text-[11px] text-[#AEC0C1] flex items-start justify-between gap-2"
                                >
                                  <span>
                                    <span className="text-[#E8AD55] font-semibold rf-nums">
                                      Day {mem.day}:
                                    </span>{' '}
                                    {mem.summary}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )
              ) : (
                /* Mini Relationship Graph (SVG) */
                <div className="rounded-2xl bg-[#1C282D] border border-white/10 p-3">
                  <div className="text-[11px] text-[#AEC0C1] mb-2">
                    Tap any colonist node to inspect their profile. Dashed gold line indicates an
                    Owed Life bond.
                  </div>
                  <svg
                    viewBox="0 0 340 240"
                    className="w-full h-auto max-h-[280px] rounded-xl bg-[#11191C] border border-white/10"
                    role="img"
                    aria-label={`Relationship graph for ${pawn.name}`}
                  >
                    {(() => {
                      const cx = 170;
                      const cy = 120;
                      const radius = 84;
                      const shown = socialBonds.slice(0, 8);
                      return (
                        <>
                          {/* Subtle concentric radar rings */}
                          <circle
                            cx={cx}
                            cy={cy}
                            r={radius}
                            fill="none"
                            stroke="rgba(174, 192, 193, 0.12)"
                            strokeDasharray="3 4"
                          />
                          <circle
                            cx={cx}
                            cy={cy}
                            r={radius * 0.5}
                            fill="none"
                            stroke="rgba(174, 192, 193, 0.08)"
                          />

                          {/* Edges */}
                          {shown.map(({ other, edge }, idx) => {
                            const angle =
                              (idx / Math.max(1, shown.length)) * Math.PI * 2 - Math.PI / 2;
                            const nx = cx + Math.cos(angle) * radius;
                            const ny = cy + Math.sin(angle) * radius;
                            const tag = formatRelationTag(edge.status);
                            const isOwed = pawn.owedLifeTo === other.id || other.owedLifeTo === pawn.id;
                            const midX = (cx + nx) / 2;
                            const midY = (cy + ny) / 2;
                            const sign = edge.opinion > 0 ? `+${edge.opinion}` : `${edge.opinion}`;
                            return (
                              <g key={`edge_${other.id}`}>
                                <line
                                  x1={cx}
                                  y1={cy}
                                  x2={nx}
                                  y2={ny}
                                  stroke={isOwed ? '#E8AD55' : tag.color}
                                  strokeWidth={isOwed ? 2.4 : 1.8}
                                  strokeDasharray={isOwed ? '5 3' : undefined}
                                  strokeOpacity={0.85}
                                />
                                <rect
                                  x={midX - 15}
                                  y={midY - 8}
                                  width={30}
                                  height={16}
                                  rx={4}
                                  fill="#1C282D"
                                  stroke={tag.color}
                                  strokeWidth={0.9}
                                />
                                <text
                                  x={midX}
                                  y={midY + 3.5}
                                  textAnchor="middle"
                                  fill={tag.color}
                                  fontSize="9.5"
                                  fontWeight="700"
                                >
                                  {sign}
                                </text>
                              </g>
                            );
                          })}

                          {/* Center Pawn Node */}
                          <g>
                            <circle
                              cx={cx}
                              cy={cy}
                              r={23}
                              fill="#26363B"
                              stroke="#E8AD55"
                              strokeWidth={2.5}
                            />
                            <text
                              x={cx}
                              y={cy + 3.5}
                              textAnchor="middle"
                              fill="#F1EDE2"
                              fontSize="11"
                              fontWeight="700"
                            >
                              {pawn.name.slice(0, 7)}
                            </text>
                          </g>

                          {/* Surrounding Colonist Nodes */}
                          {shown.map(({ other, edge }, idx) => {
                            const angle =
                              (idx / Math.max(1, shown.length)) * Math.PI * 2 - Math.PI / 2;
                            const nx = cx + Math.cos(angle) * radius;
                            const ny = cy + Math.sin(angle) * radius;
                            const tag = formatRelationTag(edge.status);
                            return (
                              <g
                                key={`node_${other.id}`}
                                role="button"
                                tabIndex={0}
                                onClick={() => onSelectPawn(other.id)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    onSelectPawn(other.id);
                                  }
                                }}
                                style={{ cursor: 'pointer' }}
                              >
                                <circle
                                  cx={nx}
                                  cy={ny}
                                  r={20}
                                  fill="#1C282D"
                                  stroke={tag.color}
                                  strokeWidth={2}
                                />
                                <text
                                  x={nx}
                                  y={ny - 1}
                                  textAnchor="middle"
                                  fill="#F1EDE2"
                                  fontSize="10"
                                  fontWeight="700"
                                >
                                  {other.name.slice(0, 7)}
                                </text>
                                <text
                                  x={nx}
                                  y={ny + 10}
                                  textAnchor="middle"
                                  fill={tag.color}
                                  fontSize="8.5"
                                  fontWeight="600"
                                >
                                  {tag.label.slice(0, 7)}
                                </text>
                              </g>
                            );
                          })}
                        </>
                      );
                    })()}
                  </svg>
                </div>
              )}
            </>
          )}

          {/* ======================== TAB 6: MIND & WHY? ======================== */}
          {activeTab === 'mind' && (() => {
            const humanSummary = buildHumanMindSummary(state, pawn, impairment);
            return (
              <>
                {/* 1. Human-First Plain-English Explanation */}
                <div className="rounded-2xl bg-[#1C282D] border border-[#E8AD55]/55 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h3 className="rim-display text-sm font-bold uppercase tracking-wider text-[#E8AD55] flex items-center gap-1.5">
                      <HelpCircle className="w-4 h-4 shrink-0" />
                      Why {pawn.name} Is Doing This
                    </h3>
                    <span className="px-2 py-0.5 rounded-md bg-[#11191C] border border-white/10 text-[11px] text-[#65B5CE] font-semibold">
                      {humanSummary.headline}
                    </span>
                  </div>

                  <p className="text-sm text-[#F1EDE2] leading-relaxed">
                    {humanSummary.narrative}
                  </p>
                </div>

                {/* 2. Collapsible Secondary Utility AI Score Breakdown */}
                <div className="rounded-2xl bg-[#1C282D] border border-[#65B5CE]/35 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowScoreBreakdown((prev) => !prev)}
                    aria-expanded={showScoreBreakdown}
                    className="w-full min-h-[44px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[#26363B]/60 transition"
                  >
                    <div className="min-w-0">
                      <div className="rim-display text-xs font-bold uppercase tracking-wider text-[#65B5CE]">
                        Decision Score Breakdown
                      </div>
                      <div className="text-[11px] text-[#AEC0C1]">
                        {showScoreBreakdown
                          ? 'Hide Utility AI candidate scores & diagnostics'
                          : 'View Utility AI candidate scores, trace & diagnostics'}
                      </div>
                    </div>
                    <span className="min-w-[32px] min-h-[32px] rounded-lg bg-[#11191C]/80 border border-white/10 flex items-center justify-center text-[#65B5CE] shrink-0">
                      {showScoreBreakdown ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </span>
                  </button>

                  {showScoreBreakdown && (
                    <div className="px-3.5 pb-3.5 pt-2 border-t border-white/10 space-y-3">
                      {/* Live lastWorkReason */}
                      <div className="rounded-xl bg-[#11191C]/85 border border-white/10 p-3 text-xs text-[#F1EDE2] leading-relaxed">
                        <div className="text-[11px] uppercase tracking-wider text-[#E8AD55] font-bold mb-1">
                          Latest Decision Trace
                        </div>
                        {journey?.summary || pawn.lastWorkReason ||
                          `${pawn.name} is currently performing "${pawn.job.label}". Decision trace updates on the next AI evaluation tick.`}
                      </div>

                      {/* Top-3 Live Utility Scores */}
                      <div>
                        <div className="text-[11px] uppercase tracking-wider text-[#AEC0C1] font-semibold mb-2">
                          Top-3 Evaluated Tasks (Utility Scores)
                        </div>
                        {pawn.lastDecisionTrace && pawn.lastDecisionTrace.length > 0 ? (
                          <div className="space-y-2">
                            {(() => {
                              const maxScore = Math.max(
                                100,
                                ...pawn.lastDecisionTrace.map((e) => Math.max(1, e.score))
                              );
                              return pawn.lastDecisionTrace.slice(0, 3).map((entry, idx) => {
                                const barPct = Math.max(
                                  6,
                                  Math.min(100, (Math.max(0, entry.score) / maxScore) * 100)
                                );
                                return (
                                  <div
                                    key={`${entry.jobType}_${idx}`}
                                    className={`rounded-xl p-2.5 border ${
                                      entry.chosen
                                        ? 'bg-[#26363B] border-[#E8AD55]/60'
                                        : 'bg-[#11191C]/75 border-white/10'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-2 mb-1">
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        <span className="text-xs font-bold text-[#F1EDE2] truncate">
                                          {entry.label}
                                        </span>
                                        {entry.chosen && (
                                          <span className="px-1.5 py-0.5 rounded bg-[#E8AD55]/25 text-[#E8AD55] text-[11px] font-bold uppercase">
                                            Chosen
                                          </span>
                                        )}
                                      </div>
                                      <span className="rf-nums text-xs font-bold text-[#E8AD55] shrink-0">
                                        Score {entry.score}
                                      </span>
                                    </div>
                                    <div className="w-full h-1.5 bg-[#11191C] rounded-full overflow-hidden mb-1.5">
                                      <div
                                        className="h-full rounded-full"
                                        style={{
                                          width: `${barPct}%`,
                                          backgroundColor: entry.chosen ? '#E8AD55' : '#65B5CE',
                                        }}
                                      />
                                    </div>
                                    <div className="text-[11px] text-[#AEC0C1] leading-snug">
                                      {entry.reason}
                                    </div>
                                  </div>
                                );
                              });
                            })()}
                          </div>
                        ) : (
                          <p className="text-xs text-[#AEC0C1]">
                            No utility decision trace recorded yet — unpause simulation for a moment
                            to capture live scoring.
                          </p>
                        )}
                      </div>

                      {/* Live Diagnostics from explainWhyNotWorking */}
                      <div>
                        <div className="text-[11px] uppercase tracking-wider text-[#AEC0C1] font-semibold mb-1.5">
                          Live AI Diagnostics
                        </div>
                        <ul className="space-y-1.5">
                          {whyDiagnostics.map((reason, idx) => (
                            <li
                              key={idx}
                              className="rounded-xl bg-[#11191C]/80 border border-white/5 px-3 py-2 text-xs text-[#F1EDE2] flex items-start gap-2"
                            >
                              <span className="w-1.5 h-1.5 rounded-full bg-[#65B5CE] mt-1.5 shrink-0" />
                              <span>{reason}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  )}
                </div>

                {/* 3. Mood Meter & Active Thoughts */}
                <div className="rounded-2xl bg-[#1C282D] border border-white/10 p-3.5">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <h3 className="rim-display text-sm font-bold uppercase tracking-wider text-[#E8AD55]">
                      Morale &amp; Mental State
                    </h3>
                    <span className="rf-nums text-xs text-[#AEC0C1]">
                      Target: <strong className="text-[#F1EDE2]">{Math.round(pawn.targetMood)}%</strong>
                    </span>
                  </div>

                  <div className="flex items-end justify-between mb-1.5">
                    <span className="rim-display text-2xl font-bold rf-nums text-[#F1EDE2]">
                      {Math.round(pawn.mood)}%
                    </span>
                    <span className="text-xs text-[#AEC0C1]">
                      Break risk below <span className="text-[#F08076] rf-nums font-bold">22%</span>
                    </span>
                  </div>

                  <div className="relative w-full h-3 bg-[#26363B] rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-200"
                      style={{
                        width: `${Math.max(0, Math.min(100, pawn.mood))}%`,
                        backgroundColor:
                          pawn.mood >= 60 ? '#71BD88' : pawn.mood >= 32 ? '#F1A543' : '#E56358',
                      }}
                    />
                    {/* Break threshold tick at 22% */}
                    <div
                      className="absolute top-0 bottom-0 w-0.5 bg-[#F08076]"
                      style={{ left: '22%' }}
                      title="Mental Break threshold (22%)"
                    />
                  </div>

                  {pawn.mentalBreakUntil > state.gameTime && (
                    <div className="mt-2.5 px-3 py-2 rounded-xl bg-[#B9382F]/25 border border-[#E56358]/60 text-[#F08076] text-xs font-semibold flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        Active Mental Break: {(pawn.mentalBreakType ?? 'stress').replace(/_/g, ' ')}
                      </span>
                      <span className="rf-nums shrink-0">
                        {formatDurationSec(pawn.mentalBreakUntil - state.gameTime)} left
                      </span>
                    </div>
                  )}

                  {/* Active Thoughts List */}
                  <div className="mt-3.5">
                    <div className="text-[11px] uppercase tracking-wider text-[#AEC0C1] font-semibold mb-2">
                      Active Thoughts ({sortedThoughts.length})
                    </div>
                    {sortedThoughts.length === 0 ? (
                      <p className="text-xs text-[#AEC0C1]">
                        Calm mind — no active mood modifiers right now.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {sortedThoughts.map((t) => {
                          const rem = Math.max(0, t.expiresAt - state.gameTime);
                          const positive = t.moodDelta >= 0;
                          return (
                            <div
                              key={t.id}
                              className="rounded-xl bg-[#11191C]/80 border border-white/10 px-3 py-2 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-medium text-[#F1EDE2] truncate">
                                  {t.label}
                                </div>
                                <div className="text-[11px] text-[#AEC0C1] rf-nums">
                                  {formatDurationSec(rem)} remaining
                                </div>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded-md text-xs font-bold rf-nums shrink-0 ${
                                  positive
                                    ? 'bg-[#71BD88]/18 text-[#71BD88]'
                                    : 'bg-[#B9382F]/25 text-[#F08076]'
                                }`}
                              >
                                {positive ? `+${t.moodDelta}` : t.moodDelta}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </>
            );
          })()}

          {/* ======================== TAB 7: LIFE STORY ======================== */}
          {activeTab === 'story' && (
            <>
              {/* Brass-Trimmed Defining Moment Callout Card (strictly from real memories) */}
              {definingMemory && (
                <div className="rounded-2xl bg-gradient-to-br from-[#2B373B] via-[#1C282D] to-[#121B1F] border-2 border-[#E8AD55]/75 p-4 shadow-[0_8px_28px_rgba(232,173,85,0.14)] relative overflow-hidden">
                  <div
                    className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#cf8d36] via-[#f0be6a] to-[#cf8d36]"
                    aria-hidden="true"
                  />
                  <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#E8AD55]/22 border border-[#E8AD55]/65 text-[#E8AD55] text-xs font-bold uppercase tracking-wider">
                        <Award className="w-3.5 h-3.5" />
                        Defining Moment
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-[#11191C] border border-white/10 text-[#F1EDE2] text-[11px] font-semibold">
                        {formatMemoryKind(definingMemory.kind)}
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded-md bg-[#E8AD55]/18 border border-[#E8AD55]/45 text-[#E8AD55] text-xs font-bold rf-nums">
                      Day {definingMemory.day}
                    </span>
                  </div>

                  <p className="text-sm sm:text-base font-semibold text-[#F1EDE2] leading-relaxed">
                    {definingMemory.summary}
                  </p>

                  <div className="mt-3 flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap text-xs">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#11191C]/85 border border-white/10 text-[#F1EDE2]">
                        <MapPin className="w-3.5 h-3.5 text-[#E8AD55]" />
                        <span>{definingMemory.place || state.colonyName}</span>
                      </span>

                      {definingMemory.otherName && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#11191C]/85 border border-[#65B5CE]/35 text-[#65B5CE] font-semibold">
                          <Users className="w-3.5 h-3.5" />
                          <span>With {definingMemory.otherName}</span>
                        </span>
                      )}

                      {definingMemory.eventId && (
                        <span
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#26363B] border border-[#E8AD55]/45 text-[#E8AD55] font-semibold rf-nums"
                          title={`Linked Colony Event ID: ${definingMemory.eventId}`}
                        >
                          <Link2 className="w-3.5 h-3.5" />
                          <span>
                            Event #{definingMemory.eventId}
                            {definingSharedPeers.length > 0
                              ? ` · Shared with ${definingSharedPeers.slice(0, 2).join(', ')}`
                              : ''}
                          </span>
                        </span>
                      )}
                    </div>

                    {definingOtherPawn && definingOtherPawn.id !== pawn.id && (
                      <button
                        type="button"
                        onClick={() => onSelectPawn(definingOtherPawn.id)}
                        className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-semibold flex items-center gap-1.5 shrink-0 transition"
                      >
                        <span>Inspect {definingOtherPawn.name}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Chronological Visual Timeline */}
              <div className="rounded-2xl bg-[#1C282D] border border-white/10 p-3.5">
                <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
                  <h3 className="rim-display text-sm font-bold uppercase tracking-wider text-[#E8AD55]">
                    Personal Timeline
                  </h3>
                  <span className="text-[11px] text-[#AEC0C1] rf-nums">
                    {timelineMemories.length} recorded{' '}
                    {timelineMemories.length === 1 ? 'entry' : 'entries'}
                  </span>
                </div>

                <div className="relative pl-5 space-y-3 before:content-[''] before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-0.5 before:bg-[#26363B]">
                  {timelineMemories.map((item) => {
                    const mem = item.memory;
                    const positive = mem.moodDelta >= 0;
                    const isDefining = definingMemory?.id === mem.id;
                    return (
                      <div key={mem.id} className="relative">
                        <span
                          className="absolute -left-5 top-1.5 w-3.5 h-3.5 rounded-full border-2 border-[#1C282D]"
                          style={{
                            backgroundColor: isDefining
                              ? '#E8AD55'
                              : mem.moodDelta > 0
                                ? '#71BD88'
                                : mem.moodDelta < 0
                                  ? '#E56358'
                                  : '#65B5CE',
                          }}
                        />
                        <div
                          className={`rounded-xl bg-[#11191C]/80 border p-2.5 ${
                            isDefining ? 'border-[#E8AD55]/55' : 'border-white/10'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap mb-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="px-1.5 py-0.5 rounded bg-[#26363B] text-[#E8AD55] text-[11px] font-bold rf-nums">
                                {item.daySpan ?? `Day ${mem.day}`}
                              </span>
                              <span className="text-[11px] font-semibold text-[#AEC0C1]">
                                {formatMemoryKind(mem.kind)}
                              </span>
                              {isDefining && (
                                <span className="px-1.5 py-0.5 rounded bg-[#E8AD55]/20 border border-[#E8AD55]/45 text-[#E8AD55] text-[10px] font-bold uppercase tracking-wide">
                                  Defining
                                </span>
                              )}
                              {item.coalescedCount > 1 && (
                                <span className="px-1.5 py-0.5 rounded bg-[#65B5CE]/15 border border-[#65B5CE]/35 text-[#65B5CE] text-[10px] font-bold rf-nums">
                                  {item.coalescedCount}x Coalesced
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {mem.moodDelta !== 0 && (
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[11px] font-bold rf-nums ${
                                    positive
                                      ? 'bg-[#71BD88]/18 text-[#71BD88]'
                                      : 'bg-[#B9382F]/25 text-[#F08076]'
                                  }`}
                                >
                                  {positive ? `+${mem.moodDelta}` : mem.moodDelta} Mood
                                </span>
                              )}
                              {mem.otherName && mem.opinionDelta !== 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-[#26363B] text-[#65B5CE] text-[11px] font-semibold rf-nums">
                                  {mem.opinionDelta > 0
                                    ? `+${mem.opinionDelta}`
                                    : mem.opinionDelta}{' '}
                                  {mem.otherName}
                                </span>
                              )}
                            </div>
                          </div>
                          <p className="text-xs text-[#F1EDE2] leading-snug">{item.summary}</p>
                          {(mem.place || mem.eventId) && (
                            <div className="mt-1.5 flex items-center gap-2 flex-wrap text-[10px] text-[#AEC0C1]">
                              {mem.place && (
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="w-3 h-3 text-[#E8AD55]" />
                                  {mem.place}
                                </span>
                              )}
                              {mem.eventId && (
                                <span className="inline-flex items-center gap-1 text-[#E8AD55]/90 rf-nums">
                                  <Link2 className="w-3 h-3" />
                                  #{mem.eventId}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {/* Arrival Milestone */}
                  <div className="relative">
                    <span className="absolute -left-5 top-1.5 w-3.5 h-3.5 rounded-full bg-[#E8AD55] border-2 border-[#1C282D]" />
                    <div className="rounded-xl bg-[#11191C]/80 border border-[#E8AD55]/30 p-2.5">
                      <div className="flex items-center gap-1.5 mb-1">
                        <span className="px-1.5 py-0.5 rounded bg-[#E8AD55]/20 text-[#E8AD55] text-[11px] font-bold rf-nums">
                          Day {lifeStats.joinedDay}
                        </span>
                        <span className="text-[11px] font-semibold text-[#AEC0C1]">
                          Colony Arrival
                        </span>
                      </div>
                      <p className="text-xs text-[#F1EDE2]">
                        Arrived at {state.colonyName} ({pawn.backstory || 'Frontier Settler'}).
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Career Counters */}
              <div className="rounded-2xl bg-[#1C282D] border border-white/10 p-3.5">
                <h3 className="rim-display text-sm font-bold uppercase tracking-wider text-[#E8AD55] mb-2.5">
                  Career Record
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {[
                    {
                      label: 'Days Survived',
                      value: Math.max(1, state.day - lifeStats.joinedDay + 1),
                    },
                    { label: 'Built', value: lifeStats.structuresBuilt },
                    { label: 'Meals Cooked', value: lifeStats.mealsCooked },
                    { label: 'Raiders Downed', value: lifeStats.raidersDowned },
                    { label: 'Allies Rescued', value: lifeStats.alliesRescued },
                    { label: 'Patients Tended', value: lifeStats.patientsTended },
                    { label: 'Crops Harvested', value: lifeStats.cropsHarvested },
                    { label: 'Tiles Mined', value: lifeStats.tilesMined },
                    { label: 'Research Pts', value: Math.round(lifeStats.researchPoints) },
                    { label: 'Expeditions', value: lifeStats.expeditionsReturned },
                  ].map((stat) => (
                    <div
                      key={stat.label}
                      className="rounded-xl bg-[#11191C]/80 border border-white/10 p-2.5 text-center"
                    >
                      <div className="rim-display text-lg font-bold text-[#F1EDE2] rf-nums">
                        {stat.value}
                      </div>
                      <div className="text-[11px] text-[#AEC0C1] mt-0.5">{stat.label}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Colony Memorials */}
              <div className="rounded-2xl bg-[#1C282D] border border-[#E8AD55]/35 p-3.5">
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <h3 className="rim-display text-sm font-bold uppercase tracking-wider text-[#E8AD55]">
                    Colony Memorials
                  </h3>
                  <span className="text-[11px] text-[#AEC0C1] rf-nums">
                    {(state.memorials ?? []).length} fallen
                  </span>
                </div>

                {!state.memorials || state.memorials.length === 0 ? (
                  <p className="text-xs text-[#AEC0C1]">
                    No colonists have fallen in {state.colonyName}. May the frontier stay kind.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {state.memorials.map((memorial) => {
                      const memPawn = resolveMemorialPawn(state, memorial);
                      return (
                        <div
                          key={memorial.id}
                          className="rounded-xl bg-[#11191C]/85 border border-[#E8AD55]/30 p-3 flex items-start gap-3"
                        >
                          <div className="shrink-0">
                            <CharacterPortraitSVG pawn={memPawn} size={56} memorial />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <span className="rim-display text-base font-bold text-[#F1EDE2]">
                                {memorial.name}
                              </span>
                              <span className="text-[11px] text-[#E8AD55] rf-nums font-semibold">
                                Day {memorial.joinedDay} &ndash; Day {memorial.diedDay}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#AEC0C1] mt-0.5">
                              {memorial.backstory} &middot; {memorial.trait}
                            </div>
                            <div className="text-xs text-[#F08076] font-medium mt-1">
                              Cause: {memorial.causeOfDeath}
                            </div>
                            <p className="text-xs italic text-[#F1EDE2]/90 mt-1">
                              &ldquo;{memorial.epitaph}&rdquo;
                            </p>
                            {memorial.lifeStats && (
                              <div className="mt-1.5 flex flex-wrap gap-2 text-[11px] text-[#AEC0C1] rf-nums">
                                <span>Built {memorial.lifeStats.structuresBuilt}</span>
                                <span>&middot;</span>
                                <span>Raiders {memorial.lifeStats.raidersDowned}</span>
                                <span>&middot;</span>
                                <span>Rescued {memorial.lifeStats.alliesRescued}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default CharacterProfileModal;
