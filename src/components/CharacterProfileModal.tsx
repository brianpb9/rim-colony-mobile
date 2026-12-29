import { deskStatus, researchOnly } from '../game/ai/scholar';
import { workCapacity } from '../game/character/workCapacity';
import { hasArrived } from '../game/character/journey';
import { professionOf, limitationOf } from '../game/crew';
import { residents } from '../game/world/leadership';
import { recovering, rescueLabel, urgentPatient } from '../game/ai/rescue';
import { restJobLabel, isResting } from '../game/character/rest';
import { buildCoalescedTimelineMemories } from '../game/story/profileTimeline';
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
  Eye,
  Flame,
  Hammer,
  Heart,
  HeartHandshake,
  HeartPulse,
  HelpCircle,
  KeyRound,
  Layers,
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
  HELMETS,
  HELMET_QUALITY_ARMOR_BONUS,
  MAX_COMBAT_ARMOR_PCT,
  ROLE_LABELS,
  SHIRT_COLORS,
  SKIN_TONES,
  TECH_TREE,
  TRAIT_POOL,
  WEAPONS,
} from '../game/constants';
import {
  APPAREL_MEND_CLOTH_COST,
  APPAREL_MEND_THRESHOLD,
  APPAREL_MEND_WOOD_FALLBACK_COST,
  coatType,
  findApparelMendingStation,
  mendColonistApparel,
} from '../game/character/wardrobe';
import {
  findForgeOrWorkbenchStation,
  HELMET_REFURBISH_COSTS,
  HELMET_REFURBISH_THRESHOLD,
  refurbishColonistHelmet,
} from '../game/ai/weaponOrders';
import {
  canAfford,
  commandRescuePawn,
  computePawnCombatArmor,
  craftFlakArmor,
  craftHelmet,
  craftWeapon,
  equipColonistHelmet,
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
import {
  getColonistBonds,
  getMemoryRing,
  getPawnFocusWorkFactor,
  getRelation,
  getStressLevel,
  peekPawnPsychology,
} from '../game/social/social';
import {
  BOND_ARCHETYPE_LABELS,
  PERSONALITY_AXES,
  axisAdjective,
  computePairCompatibility,
  evaluateBondArchetype,
  getCombatBondModifiers,
  getPersonalityVectors,
  getWorkBondModifiers,
  type BondArchetype,
  type CombatBondModifiers,
  type CombatBondTrigger,
  type MemoryRingCategory,
  type MemoryRingEntry,
  type PairCompatibilityReport,
  type PersonalityAxis,
  type WorkBondModifiers,
} from '../game/social/bonds';
import {
  getActorHooks,
  getHooksAgainst,
  type ActorSecret,
  type SecretHook,
} from '../game/social/societyLegacy16';
import {
  getFamilyTreeSummary,
  resolveFamilyLifeStage,
  type EverydayBonds16State,
  type FamilyLifeStage,
  type PawnWithFamilyMeta,
} from '../game/social/everydayBonds16';
import {
  RIM_QUALITY_LABELS,
  getKinMasterworkMoodBonus,
  getPawnHeirloomBonus,
  legacyToRimQuality,
  listTrackedItems,
  traceItemProvenance,
  type HeirloomTier,
  type ItemComponentSnapshot,
  type NotableUseRecord,
  type OwnerHistoryRecord,
  type RimQualityTier,
  type TrackedItemCategory,
} from '../game/production/itemLineage';
import {
  canHostTownFestival,
  createLivingTownMemoirsState,
  createTownFestivalSupplyPool,
  deserializeLivingTownMemoirs,
  getColonistBiography,
  getFestivalCooldownRemaining,
  getLivingTownMemoirsSummary,
  getSeasonalFestivalForSeason,
  hostTownFestival,
  listMemorialHallEpitaphs,
  LIVING_TOWN_MEMOIRS_MAX_SAVE_BYTES,
  LIVING_TOWN_MEMOIRS_SAVE_VERSION,
  MAX_LIVING_MEMOIRS,
  MAX_MEMORIAL_EPITAPHS,
  MEMOIR_KIND_LABELS,
  MILESTONE_CEREMONY_IDS,
  resolveTownSeason,
  serializeLivingTownMemoirs,
  TOWN_FESTIVAL_CATALOG,
  TOWN_FESTIVAL_RESOURCE_KEYS,
  TOWN_FESTIVAL_RESOURCE_LABELS,
  TOWN_SEASON_LABELS,
  type ActiveTownFestival,
  type ColonistBiographyChapterView,
  type FestivalSupplyShortfall,
  type HostTownFestivalErrorCode,
  type LivingTownMemoirsState,
  type TownFestivalCost,
  type TownFestivalId,
  type TownFestivalResourceKey,
  type TownSeasonType,
} from '../game/systems/livingTownMemoirs';
import type {
  BodyPartSlot,
  ColonyMemorial,
  GameState,
  HelmetKind,
  HelmetQuality,
  Pawn,
  PawnMemory,
  RelationEdge,
  ResourceType,
  RoleType,
  SchedulePreset,
  SkillKey,
  WeaponType,
} from '../game/types';
import { WeaponOrders } from './WeaponOrders';
import { PersonalGoal } from './PersonalGoal';
import { WardrobePanel } from './WardrobePanel';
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

const DevAIInspector = import.meta.env?.DEV ? React.lazy(() => import('./DevAIInspector')) : null;

export { coalesceSkillEntries } from '../game/story/profileTimeline';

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
      return `Governs sight & focus. Aim retains ${accPct}% of its healthy value.`;
    case 'torso':
      return `Vital core structure. Protects overall vitality (${Math.ceil(pawn.hp)}/${pawn.maxHp} HP).`;
    case 'left_arm':
      return pawn.hasBionic
        ? `Bionic servo-arm installed (+30% speed/work). Compared with full health, work retains ${workPct}% and aim ${accPct}%.`
        : `Affects manipulation & aiming. Compared with full health, work retains ${workPct}% and aim ${accPct}%.`;
    case 'right_arm':
      return `Affects manipulation & aiming. Compared with full health, work retains ${workPct}% and aim ${accPct}%.`;
    case 'left_leg':
    case 'right_leg':
      return `Walking speed retains ${movePct}% of its healthy value.`;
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

function formatMemoryKind({kind,eventId}: PawnMemory): string {
  if (eventId==='life-place-table') return 'A shared table';
  if (eventId==='life-place-hearth') return 'Bowls by the fire';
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
    case 'wildlife_trail':
      return 'Tracks in the Rain';
    case 'reciprocity':
      return 'Repaid Favor';
    default:
      return 'Memory';
  }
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
  } else if (pawn.job.type === 'sleep' && !isResting(pawn)) {
    headline = restJobLabel(pawn);
    firstSentence = name + ' is heading to bed. Rest begins on arrival.';
  } else if (pawn.job.type === 'sleep') {
    headline = 'Recovering Energy';
    firstSentence = `${name} is getting some sleep (${restPct}% Rest) to recover strength for the next shift.`;
  } else if (pawn.job.type === 'socialize') {
    headline = 'Taking a Breather';
    firstSentence = `${name} is taking a short break to unwind and connect with the crew (Mood ${moodPct}%, Joy ${joyPct}%).`;
  } else if (pawn.job.type === 'tend' || pawn.job.type === 'rescue') {
    headline = 'Helping a Teammate';
    firstSentence = `${name} dropped routine tasks to help an injured teammate — currently ${restJobLabel(pawn).toLowerCase()}.`;
  } else if (pawn.job.type === 'idle') {
    headline = 'Between Tasks';
    firstSentence = `${name} is currently taking a quiet moment because no queued task matches their enabled work priorities nearby.`;
  } else {
    headline = restJobLabel(pawn);
    firstSentence = `${name} is focused on ${restJobLabel(pawn).toLowerCase()} because it is the most helpful available job matching their work priorities right now.`;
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

export type ProfileStressTier = 'Calm' | 'Tense' | 'Coping Break' | 'Crisis' | 'Mutation';

export interface ProfilePersonalityVectorBar {
  axis: PersonalityAxis;
  axisTitle: string;
  negLabel: string;
  posLabel: string;
  activeLabel: string;
  value: number; // -100..+100
  signedText: string;
  shift: number; // lived vector shift from core memories / mutations
  barLeftPct: number; // 0..100 for bidirectional bar fill
  barWidthPct: number; // 0..50 for bidirectional bar fill
}

export interface ProfileMemoryRingCard extends MemoryRingEntry {
  categoryLabel: string;
  isCore: boolean;
}

export interface ProfileWildermythBondCard {
  other: Pawn;
  archetype: Exclude<BondArchetype, 'none'>;
  archetypeLabel: string;
  level: number; // 1..5
  opinion: number;
  compatibility: number;
  fascination: number;
  polarity: PairCompatibilityReport['polarity'];
  activeCombatTriggers: CombatBondTrigger[];
  activeWorkTriggers: CombatBondTrigger[];
  combatPayoffSummary: string;
  workPayoffSummary: string;
  isActiveNearby: boolean;
  isRival: boolean;
}

export interface ProfileSecretItem {
  id: string;
  kind: ActorSecret['kind'];
  kindLabel: string;
  summary: string;
  severity: number;
  role: 'subject' | 'witness';
  subjectId: string;
  subjectName: string;
  knownByCount: number;
  revealedPublicly: boolean;
}

export interface ProfileHookItem {
  id: string;
  secretId: string;
  direction: 'held' | 'against';
  strength: SecretHook['strength'];
  counterpartId: string;
  counterpartName: string;
  counterpartLiving: boolean;
  formedDay: number;
  usedCount: number;
  maxUses: number;
  usesRemaining: number;
  reason: string;
}

export interface ProfileHeirloomCard {
  itemId: string;
  name: string;
  category: TrackedItemCategory;
  baseKind: string;
  qualityTier: RimQualityTier;
  qualityLabel: string;
  qualityAccent: string;
  heirloomTier: HeirloomTier;
  heirloomTierLabel: string;
  renownScore: number;
  makersMark: string | null;
  makerName: string;
  craftedDay: number;
  inspired: boolean;
  materialOrigin: string | null;
  materialsSummary: string;
  condition: number;
  maxCondition: number;
  conditionPct: number;
  repairScars: number;
  repairsCount: number;
  killCount: number;
  killDeeds: NotableUseRecord[];
  components: ItemComponentSnapshot[];
  ownerHistory: OwnerHistoryRecord[];
  bondSummary: string | null;
  timeline: string[];
}

export interface CharacterProfileSoulModel {
  mind: {
    stress: number; // 0..400
    stressMax: 400;
    stressPct: number;
    stressLevel: 0 | 1 | 2 | 3 | 4;
    stressTier: ProfileStressTier;
    stressColor: string;
    thresholds: readonly [100, 200, 300, 400];
    focus: number; // 0..100
    focusColor: string;
    focusWorkSpeedMult: number;
    focusQualityShift: -1 | 0 | 1;
    copingTraits: string[];
    mutatedTraits: string[];
    vectors: ProfilePersonalityVectorBar[];
    coreMemories: ProfileMemoryRingCard[];
    shortTermMemories: ProfileMemoryRingCard[];
  };
  social: {
    combatModifiers: CombatBondModifiers;
    workModifiers: WorkBondModifiers;
    bondCards: ProfileWildermythBondCard[];
    secrets: ProfileSecretItem[];
    hooksHeld: ProfileHookItem[];
    hooksAgainst: ProfileHookItem[];
  };
  equipment: {
    heirlooms: ProfileHeirloomCard[];
    kinMasterworkBonus: { bonus: number; reason: string; itemId: string } | null;
    heirloomMoodBonus: { moodBonus: number; bondedItemIds: string[]; storiedItemIds: string[] };
  };
}

const PROFILE_AXIS_POLES: Record<PersonalityAxis, { title: string; neg: string; pos: string }> = {
  compassion: { title: 'Compassion', neg: 'Callous', pos: 'Compassionate' },
  ambition: { title: 'Ambition', neg: 'Content', pos: 'Ambitious' },
  honor: { title: 'Honor', neg: 'Deceitful', pos: 'Honorable' },
  greed: { title: 'Generosity vs Greed', neg: 'Generous', pos: 'Greedy' },
  courage: { title: 'Courage', neg: 'Cautious', pos: 'Courageous' },
  zeal: { title: 'Conviction', neg: 'Skeptical', pos: 'Zealous' },
  sociability: { title: 'Sociability', neg: 'Reclusive', pos: 'Sociable' },
  curiosity: { title: 'Curiosity', neg: 'Traditional', pos: 'Curious' },
};

const MEMORY_RING_CATEGORY_LABELS: Record<MemoryRingCategory, string> = {
  combat_loss: 'Combat Loss',
  combat_triumph: 'Combat Triumph',
  craft_triumph: 'Craft Triumph',
  rescue: 'Rescue',
  betrayal: 'Betrayal',
  romance: 'Romance',
  wedding: 'Wedding',
  grief: 'Grief',
  feast: 'Feast',
  scandal: 'Scandal',
  mentorship: 'Mentorship',
  hardship: 'Hardship',
  trait_mutation: 'Trait Mutation',
  social: 'Social',
};

function formatProfileToken(raw: string): string {
  return raw
    .split('_')
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ');
}

function resolveProfileStressTier(stress: number): { tier: ProfileStressTier; color: string } {
  if (stress >= 300) return { tier: 'Mutation', color: '#E56358' };
  if (stress >= 200) return { tier: 'Crisis', color: '#F08076' };
  if (stress >= 100) return { tier: 'Coping Break', color: '#F1A543' };
  if (stress >= 50) return { tier: 'Tense', color: '#E8AD55' };
  return { tier: 'Calm', color: '#71BD88' };
}

function profileQualityAccent(tier: RimQualityTier): string {
  switch (tier) {
    case 'legendary':
      return '#F0BE6A';
    case 'masterwork':
      return '#E8AD55';
    case 'excellent':
      return '#65B5CE';
    case 'good':
      return '#71BD88';
    case 'normal':
      return '#BEC9CD';
    case 'poor':
      return '#F1A543';
    case 'awful':
      return '#E56358';
  }
}

function profileHeirloomTierLabel(tier: HeirloomTier): string {
  switch (tier) {
    case 'legendary':
      return 'Legendary Heirloom';
    case 'heirloom':
      return 'Living Heirloom';
    case 'storied':
      return 'Storied Gear';
    case 'ordinary':
    default:
      return 'Tracked Craft';
  }
}

function profileArchetypeStyle(archetype: Exclude<BondArchetype, 'none'>): {
  color: string;
  bg: string;
  border: string;
} {
  switch (archetype) {
    case 'lovers':
      return { color: '#F08076', bg: 'rgba(240, 128, 118, 0.18)', border: 'rgba(240, 128, 118, 0.45)' };
    case 'blood_siblings':
      return { color: '#E8AD55', bg: 'rgba(232, 173, 85, 0.18)', border: 'rgba(232, 173, 85, 0.45)' };
    case 'sworn_rivals':
      return { color: '#E56358', bg: 'rgba(229, 99, 88, 0.2)', border: 'rgba(229, 99, 88, 0.5)' };
    case 'mentor_protege':
      return { color: '#65B5CE', bg: 'rgba(101, 181, 206, 0.18)', border: 'rgba(101, 181, 206, 0.45)' };
    case 'friends':
    default:
      return { color: '#71BD88', bg: 'rgba(113, 189, 136, 0.18)', border: 'rgba(113, 189, 136, 0.42)' };
  }
}

function describeArchetypePayoffs(
  archetype: Exclude<BondArchetype, 'none'>,
  level: number,
  otherName: string
): { combat: string; work: string } {
  switch (archetype) {
    case 'lovers': {
      const acc = Math.round((0.04 + level * 0.022) * 100);
      const mor = Math.round(4 + level * 2);
      const veng = Math.round((0.12 + level * 0.046) * 100);
      const spd = Math.round((0.04 + level * 0.018) * 100);
      return {
        combat: `Side by Side (+${acc}% acc, +${mor} morale) · Lover's Vengeance (+${veng}% dmg if ${otherName} is endangered)`,
        work: `Easy Rhythm (+${spd}% work pace alongside ${otherName})`,
      };
    }
    case 'blood_siblings': {
      const cov = Math.round((0.06 + level * 0.038) * 100);
      const res = Math.round((0.12 + level * 0.06) * 100);
      const spd = Math.round((0.04 + level * 0.018) * 100);
      return {
        combat: `Got Your Back (+${cov}% cover & +${res}% rescue speed with shieldmate ${otherName})`,
        work: `Easy Rhythm (+${spd}% work pace alongside ${otherName})`,
      };
    }
    case 'mentor_protege': {
      const acc = Math.round((0.04 + level * 0.016) * 100);
      const steady = Math.round((0.08 + level * 0.04) * 100);
      const spd = Math.round((0.08 + level * 0.028) * 100);
      const qual = Math.round((0.05 + level * 0.03) * 100);
      return {
        combat: `Steady Instruction (+${acc}% acc & -${steady}% combat stress beside ${otherName})`,
        work: `Guided Craft (+${spd}% work speed & +${qual}% craft quality chance with ${otherName})`,
      };
    }
    case 'sworn_rivals': {
      const crit = Math.round((0.14 + level * 0.068) * 100);
      const ref = Math.round(Math.min(0.65, 0.16 + level * 0.09) * 100);
      const pen = Math.round((0.07 + level * 0.026) * 100);
      return {
        combat: `Watch This! (+${crit}% crit burst outdoing ${otherName}, ${ref}% assist refusal friction)`,
        work: `Rival Friction (-${pen}% joint work pace when sharing a bench with ${otherName})`,
      };
    }
    case 'friends':
    default: {
      const cov = Math.round((0.04 + level * 0.03) * 100);
      const spd = Math.round((0.04 + level * 0.018) * 100);
      return {
        combat: `Got Your Back (+${cov}% cover fighting near friend ${otherName})`,
        work: `Easy Rhythm (+${spd}% work pace beside ${otherName})`,
      };
    }
  }
}

function profileHasFullLegacyStore(state: GameState): boolean {
  const raw = (state as GameState & { societyLegacy16?: { version?: unknown; secrets?: unknown } })
    .societyLegacy16;
  return Boolean(raw && raw.version === 1 && Array.isArray(raw.secrets));
}

function resolveProfileActorName(state: GameState, actorId: string): { name: string; living: boolean } {
  const found = state.pawns.find((p) => p.id === actorId);
  if (found) {
    return { name: found.dead ? `${found.name} (Fallen)` : found.name, living: !found.dead };
  }
  const memorial = state.memorials?.find((m) => m.id === actorId);
  if (memorial) return { name: `${memorial.name} (Fallen)`, living: false };
  return { name: 'Unknown Settler', living: false };
}

/**
 * Pure view-model builder for CharacterProfileModal's Character Soul & Attachment sections:
 * - Mind & Memories: 8 CK3 Personality Vectors, Stress 0..400, DF Focus, DF 8+8 Memory Ring
 * - Social: Wildermyth Bond Archetype Cards + Combat/Work Payoffs + Secrets & Leverage Hooks
 * - Equipment: Living Heirloom Provenance Cards + Kin Masterwork Bonus
 */
export function buildCharacterProfileSoulModel(
  state: GameState,
  pawn: Pawn
): CharacterProfileSoulModel {
  const psych = peekPawnPsychology(pawn);
  const stress = Math.round(Math.max(0, Math.min(400, psych.stress)));
  const stressLevel = getStressLevel(stress);
  const stressInfo = resolveProfileStressTier(stress);
  const stressPct = Math.round((stress / 400) * 100);

  const focusInfo = getPawnFocusWorkFactor(pawn);
  const focus = Math.round(Math.max(0, Math.min(100, focusInfo.focus)));
  const focusColor = focus >= 65 ? '#65B5CE' : focus >= 35 ? '#E8AD55' : '#E56358';

  const rawVectors = getPersonalityVectors(pawn);
  const vectors: ProfilePersonalityVectorBar[] = PERSONALITY_AXES.map((axis) => {
    const value = rawVectors[axis];
    const poles = PROFILE_AXIS_POLES[axis];
    const activeLabel = axisAdjective(axis, value);
    const halfWidth = Math.abs(value) / 2;
    const barLeftPct = value >= 0 ? 50 : 50 - halfWidth;
    const shift = Math.round(psych.vectorShifts?.[axis] ?? 0);
    return {
      axis,
      axisTitle: poles.title,
      negLabel: poles.neg,
      posLabel: poles.pos,
      activeLabel,
      value,
      signedText: value >= 0 ? `+${value}` : `${value}`,
      shift,
      barLeftPct,
      barWidthPct: halfWidth,
    };
  });

  const ring = getMemoryRing(pawn);
  const coreMemories: ProfileMemoryRingCard[] = ring.core.slice(0, 8).map((m) => ({
    ...m,
    categoryLabel: MEMORY_RING_CATEGORY_LABELS[m.category] ?? formatProfileToken(m.category),
    isCore: true,
  }));
  const shortTermMemories: ProfileMemoryRingCard[] = ring.shortTerm.slice(0, 8).map((m) => ({
    ...m,
    categoryLabel: MEMORY_RING_CATEGORY_LABELS[m.category] ?? formatProfileToken(m.category),
    isCore: false,
  }));

  // Social: Wildermyth Bond Archetype Cards + Combat/Work Modifiers
  const combatModifiers = getCombatBondModifiers(state, pawn);
  const workModifiers = getWorkBondModifiers(state, pawn);
  const bondCards: ProfileWildermythBondCard[] = [];

  for (const other of state.pawns) {
    if (other.id === pawn.id || other.faction !== 'colony') continue;
    const summary = evaluateBondArchetype(state, pawn, other);
    if (summary.archetype === 'none' || summary.level <= 0) continue;

    const compat = computePairCompatibility(pawn, other);
    const activeCombatTriggers = combatModifiers.triggers.filter((t) => t.otherId === other.id);
    const activeWorkTriggers = workModifiers.triggers.filter((t) => t.otherId === other.id);
    const payoffs = describeArchetypePayoffs(summary.archetype, summary.level, other.name);

    bondCards.push({
      other,
      archetype: summary.archetype,
      archetypeLabel: BOND_ARCHETYPE_LABELS[summary.archetype],
      level: summary.level,
      opinion: Math.round(summary.opinion),
      compatibility: compat.compatibility,
      fascination: compat.fascination,
      polarity: compat.polarity,
      activeCombatTriggers,
      activeWorkTriggers,
      combatPayoffSummary:
        activeCombatTriggers.length > 0
          ? activeCombatTriggers.map((t) => `${t.effectName}: ${t.detail}`).join(' · ')
          : payoffs.combat,
      workPayoffSummary:
        activeWorkTriggers.length > 0
          ? activeWorkTriggers.map((t) => `${t.effectName}: ${t.detail}`).join(' · ')
          : payoffs.work,
      isActiveNearby: activeCombatTriggers.length > 0 || activeWorkTriggers.length > 0,
      isRival: summary.archetype === 'sworn_rivals',
    });
  }

  const archetypeOrder: Record<Exclude<BondArchetype, 'none'>, number> = {
    lovers: 5,
    blood_siblings: 4,
    sworn_rivals: 3,
    mentor_protege: 2,
    friends: 1,
  };
  bondCards.sort(
    (a, b) =>
      Number(b.isActiveNearby) - Number(a.isActiveNearby) ||
      archetypeOrder[b.archetype] - archetypeOrder[a.archetype] ||
      b.level - a.level ||
      Math.abs(b.opinion) - Math.abs(a.opinion) ||
      a.other.name.localeCompare(b.other.name)
  );

  // Social: Secrets & Leverage Hooks from societyLegacy16 (pure read-only guard)
  const secrets: ProfileSecretItem[] = [];
  const hooksHeld: ProfileHookItem[] = [];
  const hooksAgainst: ProfileHookItem[] = [];

  if (profileHasFullLegacyStore(state)) {
    const store = (
      state as GameState & { societyLegacy16: { secrets: ActorSecret[] } }
    ).societyLegacy16;

    for (const sec of store.secrets) {
      if (sec.subjectId !== pawn.id && !sec.holderIds.includes(pawn.id)) continue;
      const subjectInfo = resolveProfileActorName(state, sec.subjectId);
      secrets.push({
        id: sec.id,
        kind: sec.kind,
        kindLabel: formatProfileToken(sec.kind),
        summary: sec.summary,
        severity: sec.severity,
        role: sec.subjectId === pawn.id ? 'subject' : 'witness',
        subjectId: sec.subjectId,
        subjectName: subjectInfo.name,
        knownByCount: sec.holderIds.length,
        revealedPublicly: sec.revealedPublicly,
      });
    }
    secrets.sort((a, b) => b.severity - a.severity || a.id.localeCompare(b.id));

    for (const h of getActorHooks(state, pawn.id)) {
      const targetInfo = resolveProfileActorName(state, h.targetId);
      hooksHeld.push({
        id: h.id,
        secretId: h.secretId,
        direction: 'held',
        strength: h.strength,
        counterpartId: h.targetId,
        counterpartName: targetInfo.name,
        counterpartLiving: targetInfo.living,
        formedDay: h.formedDay,
        usedCount: h.usedCount,
        maxUses: h.maxUses,
        usesRemaining: Math.max(0, h.maxUses - h.usedCount),
        reason: h.reason,
      });
    }

    for (const h of getHooksAgainst(state, pawn.id)) {
      const holderInfo = resolveProfileActorName(state, h.holderId);
      hooksAgainst.push({
        id: h.id,
        secretId: h.secretId,
        direction: 'against',
        strength: h.strength,
        counterpartId: h.holderId,
        counterpartName: holderInfo.name,
        counterpartLiving: holderInfo.living,
        formedDay: h.formedDay,
        usedCount: h.usedCount,
        maxUses: h.maxUses,
        usesRemaining: Math.max(0, h.maxUses - h.usedCount),
        reason: h.reason,
      });
    }
  }

  // Equipment: Living Heirloom Provenance Cards from itemLineage.ts
  const heldItems = listTrackedItems(state, { holderId: pawn.id });
  const categoryRank: Record<TrackedItemCategory, number> = {
    weapon: 4,
    armor: 3,
    tool: 2,
    garment: 1,
  };
  heldItems.sort(
    (a, b) =>
      categoryRank[b.category] - categoryRank[a.category] ||
      b.renownScore - a.renownScore ||
      (b.killCount ?? 0) - (a.killCount ?? 0) ||
      a.id.localeCompare(b.id)
  );

  const heirlooms: ProfileHeirloomCard[] = heldItems.map((item) => {
    const qualityTier = item.qualityTier ?? legacyToRimQuality(item.quality);
    const trace = traceItemProvenance(state, item.id);
    const materialsSummary =
      trace?.materialsSummary ??
      (Object.entries(item.materialsUsed)
        .map(([k, n]) => `${n} ${k}`)
        .join(', ') ||
        'Frontier stock');
    return {
      itemId: item.id,
      name: item.name,
      category: item.category,
      baseKind: item.baseKind,
      qualityTier,
      qualityLabel: RIM_QUALITY_LABELS[qualityTier],
      qualityAccent: profileQualityAccent(qualityTier),
      heirloomTier: item.heirloomTier,
      heirloomTierLabel: profileHeirloomTierLabel(item.heirloomTier),
      renownScore: item.renownScore,
      makersMark: item.makersMark ?? null,
      makerName: item.makerName,
      craftedDay: item.craftedDay,
      inspired: Boolean(item.inspired),
      materialOrigin: item.materialOrigin ?? null,
      materialsSummary,
      condition: Math.round(item.condition),
      maxCondition: Math.round(item.maxCondition),
      conditionPct: Math.round((item.condition / Math.max(1, item.maxCondition)) * 100),
      repairScars: item.repairScars ?? item.repairs.length,
      repairsCount: item.repairs.length,
      killCount: item.killCount ?? 0,
      killDeeds: [...item.notableUses].reverse(),
      components: item.components ? item.components.map((c) => ({ ...c })) : [],
      ownerHistory: [...item.ownerHistory],
      bondSummary: item.recipientBond?.memorySummary ?? null,
      timeline: trace?.timeline ?? [],
    };
  });

  const kinMasterwork = getKinMasterworkMoodBonus(state, pawn);
  const heirloomMoodBonus = getPawnHeirloomBonus(state, pawn.id);

  return {
    mind: {
      stress,
      stressMax: 400,
      stressPct,
      stressLevel,
      stressTier: stressInfo.tier,
      stressColor: stressInfo.color,
      thresholds: [100, 200, 300, 400] as const,
      focus,
      focusColor,
      focusWorkSpeedMult: focusInfo.workSpeedMultiplier,
      focusQualityShift: focusInfo.qualityShift,
      copingTraits: psych.copingTraits.map(formatProfileToken),
      mutatedTraits: [...psych.mutatedTraits],
      vectors,
      coreMemories,
      shortTermMemories,
    },
    social: {
      combatModifiers,
      workModifiers,
      bondCards,
      secrets,
      hooksHeld,
      hooksAgainst,
    },
    equipment: {
      heirlooms,
      kinMasterworkBonus: kinMasterwork
        ? { bonus: kinMasterwork.bonus, reason: kinMasterwork.reason, itemId: kinMasterwork.item.id }
        : null,
      heirloomMoodBonus,
    },
  };
}

export interface ProfileLineagePersonLink {
  id: string;
  name: string;
  alive: boolean;
  selectable: boolean;
  skillLabel?: string;
  sessions?: number;
}

export interface ProfileNamedFamilyHeirloom {
  id: string;
  itemName: string;
  baseItem: string;
  houseName: string;
  ownerId: string;
  ownerName: string;
  partnerId: string;
  partnerName: string;
  day: number;
  role: 'holder' | 'honoree';
}

export interface ProfileFamilyLineageViewModel {
  generation: number;
  lifeStage: FamilyLifeStage;
  lifeStageLabel: 'Child' | 'Youth' | 'Adult' | 'Elder';
  badgeText: string;
  houseName: string | null;
  parents: ProfileLineagePersonLink[];
  children: ProfileLineagePersonLink[];
  mentor: ProfileLineagePersonLink | null;
  wards: ProfileLineagePersonLink[];
  namedHeirlooms: ProfileNamedFamilyHeirloom[];
  hasLineageDetails: boolean;
}

const PROFILE_LIFE_STAGE_LABELS: Record<FamilyLifeStage, 'Child' | 'Youth' | 'Adult' | 'Elder'> = {
  child: 'Child',
  youth: 'Youth',
  adult: 'Adult',
  elder: 'Elder',
};

const PROFILE_SKILL_LABELS: Record<SkillKey, string> = {
  shooting: 'Shooting',
  melee: 'Melee',
  construction: 'Construction',
  mining: 'Mining',
  growing: 'Growing',
  cooking: 'Cooking',
  medical: 'Medical',
  intellectual: 'Intellectual',
};

function profileLifeStageBadgeClasses(stage: FamilyLifeStage): string {
  switch (stage) {
    case 'child':
      return 'bg-[#71BD88]/18 border-[#71BD88]/50 text-[#9CE3B2]';
    case 'youth':
      return 'bg-[#65B5CE]/18 border-[#65B5CE]/50 text-[#98DBEC]';
    case 'elder':
      return 'bg-[#E8AD55]/18 border-[#E8AD55]/55 text-[#FFE0A3]';
    case 'adult':
    default:
      return 'bg-[#26363B] border-white/15 text-[#DAE4E5]';
  }
}

/**
 * Pure read-only family lineage & life-stage view-model for CharacterProfileModal.
 * Uses Wave 15 `resolveFamilyLifeStage(pawn)` + `(pawn.generation ?? 1)` and surfaces
 * parent/child/mentor links plus named family heirlooms with zero mutation on legacy saves.
 */
export function buildPawnFamilyLineageViewModel(
  state: GameState,
  pawn: Pawn
): ProfileFamilyLineageViewModel {
  const pawns = Array.isArray(state?.pawns) ? state.pawns : [];
  const memorials = Array.isArray(state?.memorials) ? state.memorials : [];
  const pawnById = new Map<string, Pawn>(pawns.map((p) => [p.id, p]));
  const memorialById = new Map<string, ColonyMemorial>(memorials.map((m) => [m.id, m]));

  const eb = (state as GameState & { everydayBonds16?: EverydayBonds16State })?.everydayBonds16;
  const fl = eb?.version === 1 ? eb.familyLegacy : undefined;
  const safeState: GameState = {
    ...state,
    pawns,
  };
  const summary = getFamilyTreeSummary(safeState);

  const meta = pawn as PawnWithFamilyMeta;
  const memberRec = fl?.members?.[pawn.id];
  const civicChild = state?.civicLife?.children?.find((c) => c.id === pawn.id);
  const rawGen =
    typeof meta.generation === 'number' && Number.isFinite(meta.generation) && meta.generation >= 1
      ? Math.floor(meta.generation)
      : typeof memberRec?.generation === 'number' &&
          Number.isFinite(memberRec.generation) &&
          memberRec.generation >= 1
        ? Math.floor(memberRec.generation)
        : civicChild && Number.isFinite(civicChild.generation) && civicChild.generation >= 1
          ? Math.floor(civicChild.generation)
          : 1;

  const lifeStage = resolveFamilyLifeStage(pawn);
  const lifeStageLabel = PROFILE_LIFE_STAGE_LABELS[lifeStage] ?? 'Adult';
  const badgeText = `Gen ${rawGen} · ${lifeStageLabel}`;

  const resolveLink = (
    id: string,
    extra?: { skillLabel?: string; sessions?: number }
  ): ProfileLineagePersonLink | null => {
    if (!id || id === pawn.id) return null;
    const foundPawn = pawnById.get(id);
    if (foundPawn) {
      return {
        id,
        name: foundPawn.name,
        alive: !foundPawn.dead,
        selectable: true,
        ...extra,
      };
    }
    const foundMemorial = memorialById.get(id);
    if (foundMemorial) {
      return {
        id,
        name: foundMemorial.name,
        alive: false,
        selectable: false,
        ...extra,
      };
    }
    const stored = fl?.members?.[id];
    if (stored?.name) {
      return {
        id,
        name: stored.name,
        alive: false,
        selectable: false,
        ...extra,
      };
    }
    return null;
  };

  // Parents (deduped)
  const rawParentIds: string[] = [];
  if (Array.isArray(meta.parentIds)) rawParentIds.push(...meta.parentIds);
  if (Array.isArray(memberRec?.parentIds)) rawParentIds.push(...memberRec.parentIds);
  if (civicChild?.parent) rawParentIds.push(civicChild.parent);
  const parents: ProfileLineagePersonLink[] = [];
  const parentSeen = new Set<string>();
  for (const pid of rawParentIds) {
    if (!pid || parentSeen.has(pid)) continue;
    const link = resolveLink(pid);
    if (link) {
      parentSeen.add(pid);
      parents.push(link);
    }
  }

  // Children (from live pawns, familyLegacy members, or family groups)
  const childSeen = new Set<string>();
  const children: ProfileLineagePersonLink[] = [];
  const pushChild = (cid: string) => {
    if (!cid || cid === pawn.id || childSeen.has(cid)) return;
    const link = resolveLink(cid);
    if (link) {
      childSeen.add(cid);
      children.push(link);
    }
  };
  for (const candidate of pawns) {
    if (candidate.id === pawn.id) continue;
    const cMeta = candidate as PawnWithFamilyMeta;
    const cParents = Array.isArray(cMeta.parentIds)
      ? cMeta.parentIds
      : fl?.members?.[candidate.id]?.parentIds ?? [];
    if (cParents.includes(pawn.id)) {
      pushChild(candidate.id);
    }
  }
  for (const fam of summary.families) {
    if (fam.spouseIds.includes(pawn.id)) {
      for (const cid of fam.childIds) pushChild(cid);
    }
  }

  // Mentor & Wards (combining pawn.mentorId, pawn.origin.mentorId, familyLegacy & mentorshipPairs)
  const mentorshipPairs = summary.mentorshipPairs ?? [];
  const mentorPairForPawn = mentorshipPairs.find((mp) => mp.learnerId === pawn.id);
  const mentorId =
    pawn.mentorId ?? pawn.origin?.mentorId ?? memberRec?.mentorId ?? mentorPairForPawn?.mentorId;
  const mentor = mentorId
    ? resolveLink(mentorId, mentorPairForPawn
        ? {
            skillLabel: PROFILE_SKILL_LABELS[mentorPairForPawn.skill] ?? mentorPairForPawn.skill,
            sessions: mentorPairForPawn.sessions,
          }
        : undefined)
    : null;

  const wardSeen = new Set<string>();
  const wards: ProfileLineagePersonLink[] = [];
  const pushWard = (wid: string, extra?: { skillLabel?: string; sessions?: number }) => {
    if (!wid || wid === pawn.id || wardSeen.has(wid)) return;
    const link = resolveLink(wid, extra);
    if (link) {
      wardSeen.add(wid);
      wards.push(link);
    }
  };
  for (const mp of mentorshipPairs) {
    if (mp.mentorId === pawn.id) {
      pushWard(mp.learnerId, {
        skillLabel: PROFILE_SKILL_LABELS[mp.skill] ?? mp.skill,
        sessions: mp.sessions,
      });
    }
  }
  for (const wid of memberRec?.wardIds ?? []) {
    pushWard(wid);
  }
  for (const candidate of pawns) {
    if (candidate.id !== pawn.id && (candidate.mentorId === pawn.id || candidate.origin?.mentorId === pawn.id)) {
      pushWard(candidate.id);
    }
  }

  // House Name
  const matchingFamily = summary.families.find(
    (fam) => fam.spouseIds.includes(pawn.id) || fam.childIds.includes(pawn.id)
  );
  const houseName = matchingFamily?.houseName ?? memberRec?.houseName ?? null;

  // Named Family Heirlooms held by or honoring this colonist
  const namedHeirlooms: ProfileNamedFamilyHeirloom[] = [];
  const heirloomNameSeen = new Set<string>();
  for (const h of summary.heirlooms) {
    if (h.ownerId !== pawn.id && h.partnerId !== pawn.id) continue;
    heirloomNameSeen.add(h.itemName);
    namedHeirlooms.push({
      id: h.id,
      itemName: h.itemName,
      baseItem: h.baseItem,
      houseName: h.houseName,
      ownerId: h.ownerId,
      ownerName: h.ownerName || pawnById.get(h.ownerId)?.name || 'Colonist',
      partnerId: h.partnerId,
      partnerName: h.partnerName || pawnById.get(h.partnerId)?.name || '',
      day: Math.max(1, Math.floor(h.day || 1)),
      role: h.ownerId === pawn.id ? 'holder' : 'honoree',
    });
  }
  if (meta.heirloomWeaponName && !heirloomNameSeen.has(meta.heirloomWeaponName)) {
    namedHeirlooms.push({
      id: `pawn_heirloom_${pawn.id}`,
      itemName: meta.heirloomWeaponName,
      baseItem: pawn.weapon || 'weapon',
      houseName: houseName ?? `House of ${pawn.name}`,
      ownerId: pawn.id,
      ownerName: pawn.name,
      partnerId: '',
      partnerName: '',
      day: Math.max(1, Math.floor(state?.day || 1)),
      role: 'holder',
    });
  }

  const hasLineageDetails =
    parents.length > 0 ||
    children.length > 0 ||
    Boolean(mentor) ||
    wards.length > 0 ||
    namedHeirlooms.length > 0;

  return {
    generation: rawGen,
    lifeStage,
    lifeStageLabel,
    badgeText,
    houseName,
    parents,
    children,
    mentor,
    wards,
    namedHeirlooms,
    hasLineageDetails,
  };
}

export interface ColonistArmorStashHelmetItem {
  id: string;
  kind: HelmetKind;
  name: string;
  quality: HelmetQuality;
  qualityLabel: string;
  conditionPct: number;
  damaged: boolean;
  armorPct: number;
  headshotMitigationPct: number;
  accuracyBonusPct: number;
  maker: string | null;
  craftedDay: number | null;
  canEquip: boolean;
}

export interface ColonistHelmetCraftOption {
  kind: HelmetKind;
  name: string;
  description: string;
  armorPct: number;
  headshotMitigationPct: number;
  accuracyBonusPct: number;
  cost: Partial<Record<ResourceType, number>>;
  clothCost: number | null;
  usingCloth: boolean;
  costSummary: string;
  unlocked: boolean;
  lockedReason: string | null;
  affordable: boolean;
  canCraft: boolean;
  disabledReason: string | null;
  stashCount: number;
}

export interface ColonistArmorUiViewModel {
  totalArmorPct: number;
  coatLabel: string;
  coatArmorPct: number;
  coatConditionPct: number | null;
  coatTattered: boolean;
  vestLabel: string;
  vestArmorPct: number;
  helmetId: string | null;
  helmetKind: HelmetKind | null;
  helmetLabel: string;
  helmetQuality: HelmetQuality | null;
  helmetQualityLabel: string | null;
  helmetConditionPct: number | null;
  helmetDamaged: boolean;
  helmetArmorPct: number;
  headshotMitigationPct: number;
  accuracyBonusPct: number;
  stashHelmets: ColonistArmorStashHelmetItem[];
  craftOptions: ColonistHelmetCraftOption[];
}

const HELMET_CRAFT_ORDER: readonly HelmetKind[] = ['cloth_hood', 'steel_helmet', 'flak_helmet'];

function formatHelmetQualityLabel(quality: HelmetQuality): string {
  if (quality === 'masterwork') return 'Masterwork';
  if (quality === 'good') return 'Good';
  return 'Normal';
}

function resolveHelmetTechName(id: string): string {
  return TECH_TREE.find((t) => t.id === id)?.name ?? id.replace(/_/g, ' ');
}

function formatHelmetResourceLabel(res: ResourceType): string {
  switch (res) {
    case 'wood':
      return 'Wood';
    case 'steel':
      return 'Steel';
    case 'stone':
      return 'Stone';
    case 'raw_food':
      return 'Raw Food';
    case 'meal':
      return 'Meals';
    case 'medicine':
      return 'Medicine';
    case 'silver':
      return 'Silver';
  }
}

/**
 * Pure zero-mutation view-model builder for colonist combat armor & craftable helmets.
 * Backed by Wave 22's computePawnCombatArmor, HELMETS, and state.helmetStash.
 * Safely handles fresh, sparse, and legacy saves without touching or mutating state.
 */
export function buildColonistArmorUiViewModel(
  state: GameState,
  pawn: Pawn
): ColonistArmorUiViewModel {
  const armor = computePawnCombatArmor(state, pawn);

  const worn = pawn?.worn;
  const coatConditionPct = worn ? Math.max(0, Math.min(100, Math.round(worn.condition))) : null;
  const coatTattered = Boolean(worn && worn.condition < 50);
  let coatLabel = 'No Coat';
  if (worn) {
    if (worn.condition <= 0) {
      coatLabel = 'Worn-Out Coat';
    } else {
      const kind = coatType(worn);
      coatLabel =
        kind === 'parka' ? 'Quilted Parka' : kind === 'wrap' ? 'Sun Wrap' : 'Patch Coat';
    }
  }

  let vestLabel = 'Unarmored';
  if (pawn?.hasArmor) {
    vestLabel = 'Composite Flak Vest';
  } else if (pawn?.workGear?.kind === 'mining') {
    vestLabel = pawn.job?.type === 'mine' ? "Miner's Armor (Mining)" : "Miner's Armor";
  } else if (pawn?.workGear?.kind === 'vest') {
    vestLabel = 'Padded Vest';
  }

  const wornHelmet = pawn?.helmet && HELMETS[pawn.helmet.kind] ? pawn.helmet : null;
  const wornHelmetDef = wornHelmet ? HELMETS[wornHelmet.kind] : null;
  const helmetConditionPct = wornHelmet
    ? Math.max(0, Math.min(100, Math.round(wornHelmet.condition)))
    : null;
  const helmetDamaged = Boolean(wornHelmet && wornHelmet.condition < 50);

  const isAliveColony = pawn?.faction === 'colony' && !pawn?.dead && !pawn?.awayOnExpeditionId;
  const campaignLocked = Boolean(state?.gameOver || state?.victory);
  const wornByAnyPawn = new Set<string>();
  if (Array.isArray(state?.pawns)) {
    for (const p of state.pawns) {
      if (p?.helmet?.id) wornByAnyPawn.add(p.helmet.id);
    }
  }

  const rawStash = Array.isArray(state?.helmetStash) ? state.helmetStash : [];
  const stashHelmets: ColonistArmorStashHelmetItem[] = rawStash
    .filter((item) => Boolean(item && typeof item.id === 'string' && HELMETS[item.kind] && !wornByAnyPawn.has(item.id)))
    .map((item) => {
      const def = HELMETS[item.kind];
      const condPct = Math.max(0, Math.min(100, Math.round(item.condition ?? 100)));
      const damaged = condPct < 50;
      const condMult = condPct <= 0 ? 0 : damaged ? 0.5 : 1;
      const qBonus = HELMET_QUALITY_ARMOR_BONUS[item.quality] ?? 0;
      return {
        id: item.id,
        kind: item.kind,
        name: def.name,
        quality: item.quality,
        qualityLabel: formatHelmetQualityLabel(item.quality),
        conditionPct: condPct,
        damaged,
        armorPct: Math.round((def.armorPct + qBonus) * condMult * 100) / 100,
        headshotMitigationPct: Math.round(def.headshotMitigationPct * condMult * 100) / 100,
        accuracyBonusPct: Math.round(def.accuracyBonus * condMult * 100),
        maker: item.maker ?? null,
        craftedDay: typeof item.craftedDay === 'number' ? item.craftedDay : null,
        canEquip: isAliveColony && !campaignLocked,
      };
    })
    .sort(
      (a, b) =>
        b.armorPct - a.armorPct ||
        b.conditionPct - a.conditionPct ||
        a.id.localeCompare(b.id)
    );

  const unlockedMap = state?.research?.unlocked ?? ({} as Record<string, boolean>);
  const resources = state?.resources ?? ({} as Partial<Record<ResourceType, number>>);
  const clothAvail = Math.floor(state?.wardrobe?.cloth ?? 0);

  const craftOptions: ColonistHelmetCraftOption[] = HELMET_CRAFT_ORDER.map((kind) => {
    const def = HELMETS[kind];
    let unlocked = true;
    let lockedReason: string | null = null;
    if (def.requiresTech && !unlockedMap[def.requiresTech]) {
      unlocked = false;
      lockedReason = `Requires ${resolveHelmetTechName(def.requiresTech)}`;
    } else if (
      def.requiresAnyTech &&
      !def.requiresAnyTech.some((techId) => Boolean(unlockedMap[techId]))
    ) {
      unlocked = false;
      lockedReason = `Requires ${def.requiresAnyTech.map(resolveHelmetTechName).join(' or ')}`;
    }

    const usingCloth = Boolean(def.clothCost && clothAvail >= def.clothCost);
    const missingEntries: string[] = [];
    let resourcesAffordable = true;
    for (const [resKey, qty] of Object.entries(def.cost) as Array<[ResourceType, number]>) {
      const have = Math.floor(resources[resKey] ?? 0);
      if (have < qty) {
        resourcesAffordable = false;
        missingEntries.push(`${qty} ${formatHelmetResourceLabel(resKey)}`);
      }
    }
    const affordable = usingCloth || resourcesAffordable;
    const baseCostText = (Object.entries(def.cost) as Array<[ResourceType, number]>)
      .map(([resKey, qty]) => `${qty} ${formatHelmetResourceLabel(resKey)}`)
      .join(' · ');
    const costSummary = def.clothCost
      ? usingCloth
        ? `${def.clothCost} Cloth`
        : `${baseCostText} or ${def.clothCost} Cloth`
      : baseCostText;

    const canCraft = !campaignLocked && unlocked && affordable;
    const disabledReason = campaignLocked
      ? 'Campaign ended'
      : !unlocked
        ? lockedReason
        : !affordable
          ? def.clothCost
            ? `Need ${def.clothCost} Cloth or ${missingEntries.join(', ')}`
            : `Need ${missingEntries.join(', ')}`
          : null;

    const stashCount = stashHelmets.filter((h) => h.kind === kind).length;

    return {
      kind,
      name: def.name,
      description: def.description,
      armorPct: def.armorPct,
      headshotMitigationPct: def.headshotMitigationPct,
      accuracyBonusPct: Math.round(def.accuracyBonus * 100),
      cost: { ...def.cost },
      clothCost: def.clothCost ?? null,
      usingCloth,
      costSummary,
      unlocked,
      lockedReason,
      affordable,
      canCraft,
      disabledReason,
      stashCount,
    };
  });

  return {
    totalArmorPct: armor.totalArmorPct,
    coatLabel,
    coatArmorPct: armor.coatArmorPct,
    coatConditionPct,
    coatTattered,
    vestLabel,
    vestArmorPct: armor.vestArmorPct,
    helmetId: wornHelmet?.id ?? null,
    helmetKind: wornHelmet?.kind ?? null,
    helmetLabel: wornHelmetDef ? wornHelmetDef.name : 'No Helmet',
    helmetQuality: wornHelmet ? wornHelmet.quality : null,
    helmetQualityLabel: wornHelmet ? formatHelmetQualityLabel(wornHelmet.quality) : null,
    helmetConditionPct,
    helmetDamaged,
    helmetArmorPct: armor.helmetArmorPct,
    headshotMitigationPct: armor.headshotMitigationPct,
    accuracyBonusPct: Math.round(armor.combatAccuracyBonus * 100),
    stashHelmets,
    craftOptions,
  };
}

export interface GearMaintenanceUiViewModel {
  hasWornCoat: boolean;
  coatName: string | null;
  coatNeedsMend: boolean;
  coatConditionPct: number | null;
  coatMendCostLabel: '2 Cloth' | '4 Wood';
  coatHasBench: boolean;
  coatBenchLabel: string | null;
  canMendCoat: boolean;
  coatDisabledReason: string | null;
  hasWornHelmet: boolean;
  helmetName: string | null;
  helmetNeedsRefurbish: boolean;
  helmetConditionPct: number | null;
  helmetRefurbishCostLabel: '2 Cloth' | '4 Steel' | '6 Steel' | null;
  helmetHasBench: boolean;
  helmetBenchLabel: string | null;
  canRefurbishHelmet: boolean;
  helmetDisabledReason: string | null;
  allGearMaintained: boolean;
}

function findOperationalStationReadOnly(
  state: GameState,
  kind: 'apparel' | 'forge'
): { type: string } | null {
  const hasFullGrid = Boolean(
    Array.isArray(state?.tiles) &&
      state.tiles.length > 0 &&
      (state.width ?? 0) > 0 &&
      (state.height ?? 0) > 0
  );
  if (hasFullGrid) {
    const tile =
      kind === 'apparel'
        ? findApparelMendingStation(state)
        : findForgeOrWorkbenchStation(state);
    return tile?.structure ? { type: tile.structure.type } : null;
  }
  if (!Array.isArray(state?.tiles)) return null;
  const allowed =
    kind === 'apparel'
      ? ['sewing_table', 'loom', 'table', 'workbench']
      : ['forge', 'table', 'workbench'];
  for (const row of state.tiles) {
    if (!Array.isArray(row)) continue;
    for (const t of row) {
      if (!t || !t.structure || t.fire || t.blueprint || t.designation === 'deconstruct') continue;
      if (!(t.structure.hp > 0)) continue;
      if (allowed.includes(t.structure.type as string)) {
        return { type: t.structure.type };
      }
    }
  }
  return null;
}

function formatMaintenanceBenchLabel(type: string | null | undefined): string | null {
  if (!type) return null;
  if (type === 'sewing_table') return 'Sewing Table';
  if (type === 'loom') return 'Weaving Loom';
  if (type === 'forge') return 'Forge';
  return 'Workbench';
}

/**
 * Pure zero-mutation view-model builder for 1-tap Coat Mending and Helmet Refurbishing.
 * Backed by Wave 24's mendColonistApparel & refurbishColonistHelmet rules.
 * Safely handles fresh, worn, tattered, and sparse/legacy saves without mutating state.
 */
export function buildGearMaintenanceUiViewModel(
  state: GameState,
  pawn: Pawn
): GearMaintenanceUiViewModel {
  const worn = pawn?.worn ?? null;
  const hasWornCoat = Boolean(worn);
  const coatName = worn
    ? (() => {
        const k = coatType(worn);
        return k === 'parka' ? 'Quilted Parka' : k === 'wrap' ? 'Sun Wrap' : 'Patch Coat';
      })()
    : null;
  const coatConditionPct =
    worn && Number.isFinite(worn.condition)
      ? Math.max(0, Math.min(100, Math.floor(worn.condition)))
      : null;
  const coatNeedsMend = Boolean(
    worn && Number.isFinite(worn.condition) && worn.condition < APPAREL_MEND_THRESHOLD
  );

  const wornHelmet = pawn?.helmet && HELMETS[pawn.helmet.kind] ? pawn.helmet : null;
  const hasWornHelmet = Boolean(wornHelmet);
  const helmetName = wornHelmet ? HELMETS[wornHelmet.kind].name : null;
  const helmetConditionPct =
    wornHelmet && Number.isFinite(wornHelmet.condition)
      ? Math.max(0, Math.min(100, Math.floor(wornHelmet.condition)))
      : null;
  const helmetNeedsRefurbish = Boolean(
    wornHelmet &&
      Number.isFinite(wornHelmet.condition) &&
      wornHelmet.condition < HELMET_REFURBISH_THRESHOLD
  );

  const availableCloth =
    state?.wardrobe && Number.isFinite(state.wardrobe.cloth) ? state.wardrobe.cloth : 0;
  const availableWood = Number.isFinite(state?.resources?.wood) ? state.resources.wood : 0;
  const availableSteel = Number.isFinite(state?.resources?.steel) ? state.resources.steel : 0;

  const coatMendCostLabel: '2 Cloth' | '4 Wood' =
    availableCloth >= APPAREL_MEND_CLOTH_COST
      ? '2 Cloth'
      : availableWood >= APPAREL_MEND_WOOD_FALLBACK_COST
        ? '4 Wood'
        : '2 Cloth';
  const hasCoatMaterials =
    availableCloth >= APPAREL_MEND_CLOTH_COST ||
    availableWood >= APPAREL_MEND_WOOD_FALLBACK_COST;

  const helmetCost = wornHelmet ? HELMET_REFURBISH_COSTS[wornHelmet.kind] : null;
  const helmetRefurbishCostLabel: '2 Cloth' | '4 Steel' | '6 Steel' | null = helmetCost
    ? helmetCost.cloth > 0
      ? '2 Cloth'
      : helmetCost.steel === 6
        ? '6 Steel'
        : '4 Steel'
    : null;
  const hasHelmetMaterials = Boolean(
    helmetCost && availableCloth >= helmetCost.cloth && availableSteel >= helmetCost.steel
  );

  const coatStation = findOperationalStationReadOnly(state, 'apparel');
  const coatHasBench = Boolean(coatStation);
  const helmetStation = findOperationalStationReadOnly(state, 'forge');
  const helmetHasBench = Boolean(helmetStation);

  const campaignLocked = Boolean(state?.gameOver || state?.victory);
  const isColonyAliveAtCamp = Boolean(
    pawn && pawn.faction === 'colony' && !pawn.dead && !pawn.awayOnExpeditionId
  );
  const pawnsList = Array.isArray(state?.pawns) ? state.pawns : [];
  const pawnInState = Boolean(
    isColonyAliveAtCamp &&
      pawnsList.some(
        (p) => p && p.id === pawn.id && p.faction === 'colony' && !p.dead && !p.awayOnExpeditionId
      )
  );
  const hasAbleActor = Boolean(
    pawnInState &&
      (!pawn.downed ||
        pawnsList.some(
          (p) => p && p.faction === 'colony' && !p.dead && !p.downed && !p.awayOnExpeditionId
        ))
  );

  let coatDisabledReason: string | null = null;
  if (coatNeedsMend) {
    if (campaignLocked) coatDisabledReason = 'Campaign ended';
    else if (!isColonyAliveAtCamp)
      coatDisabledReason = pawn?.awayOnExpeditionId
        ? 'Colonist is away on expedition'
        : 'Colonist unavailable at camp';
    else if (!coatHasBench) coatDisabledReason = 'Build a sewing table, loom, or workbench';
    else if (!hasCoatMaterials) coatDisabledReason = 'Need 2 Cloth or 4 Wood';
    else if (!hasAbleActor) coatDisabledReason = 'No able colonist available at camp';
  }
  const canMendCoat = coatNeedsMend && coatDisabledReason === null;

  let helmetDisabledReason: string | null = null;
  if (helmetNeedsRefurbish) {
    if (campaignLocked) helmetDisabledReason = 'Campaign ended';
    else if (!isColonyAliveAtCamp)
      helmetDisabledReason = pawn?.awayOnExpeditionId
        ? 'Colonist is away on expedition'
        : 'Colonist unavailable at camp';
    else if (!helmetHasBench) helmetDisabledReason = 'Build a forge or workbench';
    else if (!hasHelmetMaterials)
      helmetDisabledReason = `Need ${helmetRefurbishCostLabel ?? 'materials'}`;
    else if (!hasAbleActor) helmetDisabledReason = 'No able colonist available at camp';
  }
  const canRefurbishHelmet = helmetNeedsRefurbish && helmetDisabledReason === null;

  const allGearMaintained =
    (hasWornCoat || hasWornHelmet) && !coatNeedsMend && !helmetNeedsRefurbish;

  return {
    hasWornCoat,
    coatName,
    coatNeedsMend,
    coatConditionPct,
    coatMendCostLabel,
    coatHasBench,
    coatBenchLabel: formatMaintenanceBenchLabel(coatStation?.type),
    canMendCoat,
    coatDisabledReason,
    hasWornHelmet,
    helmetName,
    helmetNeedsRefurbish,
    helmetConditionPct,
    helmetRefurbishCostLabel,
    helmetHasBench,
    helmetBenchLabel: formatMaintenanceBenchLabel(helmetStation?.type),
    canRefurbishHelmet,
    helmetDisabledReason,
    allGearMaintained,
  };
}

// ============================================================================
// Wave 53 Track 2: Colonist Life-Story Memoirs, Memorial Hall & Town Festivals
// Pure zero-mutation view-model + atomic paid zero-freebie festival hosting
// with compact ({ v: 1, d, p }) persistence into livingExpansion.townMemoirs.
// ============================================================================

export const WAVE53_TOWN_MEMOIRS_UNLOCK_DAY = 8;
const WAVE53_TOWN_MEMOIRS_MAX_WRAPPER_BYTES = LIVING_TOWN_MEMOIRS_MAX_SAVE_BYTES;

interface CompactWave53TownMemoirsWrapper {
  v: number;
  d: number;
  p: Record<string, unknown>;
}

type StateWithLivingTownMemoirs = GameState & {
  livingExpansion?: {
    townMemoirs?: unknown;
    [key: string]: unknown;
  };
};

export interface Wave53FestivalCostItemVm {
  key: TownFestivalResourceKey;
  label: string;
  required: number;
  available: number;
  shortfall: number;
}

export interface Wave53TownFestivalCardVm {
  id: TownFestivalId;
  name: string;
  shortLabel: string;
  category: 'seasonal' | 'milestone';
  categoryLabel: string;
  season: TownSeasonType | null;
  seasonLabel: string | null;
  description: string;
  cost: TownFestivalCost;
  costItems: Wave53FestivalCostItemVm[];
  costLabel: string;
  moraleBoostLabel: string;
  unityBoostLabel: string;
  neighborGoodwillLabel: string;
  cooldownRemaining: number;
  alreadyHostedThisYear: boolean;
  canHost: boolean;
  disabledReason: string | null;
}

export interface Wave53ActiveTownFestivalVm {
  id: TownFestivalId;
  name: string;
  categoryLabel: string;
  seasonLabel: string;
  spectacleBanner: string;
  startedDay: number;
  endsOnDay: number;
  attendeeCount: number;
  attendanceRate: number;
  moraleBoost: number;
  unityBoost: number;
  neighborGoodwillDelta: number;
  invitedNeighborName: string | null;
  featuredColonistNames: string[];
  honoreeNames: string[];
}

export interface Wave53SelectedMemoirVm {
  hasMemoir: boolean;
  colonistId: string;
  colonistName: string;
  status: 'living' | 'memorialized';
  legacyTitle: string;
  joinedDay: number;
  lastUpdatedDay: number;
  honoredDay: number | null;
  honorsCount: number;
  chapters: ColonistBiographyChapterView[];
  notableHonorLabels: string[];
  epitaph: string | null;
  narrative: string;
  emptyNotice: string | null;
}

export interface Wave53MemorialEpitaphVm {
  colonistId: string;
  colonistName: string;
  legacyTitle: string;
  joinedDay: number;
  honoredDay: number;
  honorsCount: number;
  notableHonorLabels: string[];
  epitaph: string;
}

export interface Wave53TownMemoirsViewModel {
  isLiveState: boolean;
  day: number;
  minUnlockDay: number;
  unlocked: boolean;
  daysUntilUnlock: number;
  lockedNotice: string | null;
  season: TownSeasonType;
  seasonLabel: string;
  year: number;
  dayInSeason: number;
  supplies: {
    meal: number;
    wood: number;
    silver: number;
  };
  participantCount: number;
  activeFestival: Wave53ActiveTownFestivalVm | null;
  currentSeasonFestival: Wave53TownFestivalCardVm;
  milestoneCeremonies: Wave53TownFestivalCardVm[];
  totalFestivalsHosted: number;
  seasonalFestivalsHosted: number;
  milestoneCeremoniesHosted: number;
  activeMoraleCapBonus: number;
  livingMemoirCount: number;
  maxLivingMemoirs: number;
  memorialEpitaphCount: number;
  maxMemorialEpitaphs: number;
  selectedMemoir: Wave53SelectedMemoirVm;
  memorialEpitaphs: Wave53MemorialEpitaphVm[];
  recentChronicle: string[];
  aiMindDigest: string;
}

export interface Wave53HostTownFestivalUiActionResult {
  ok: boolean;
  errorCode?: HostTownFestivalErrorCode | 'locked_day';
  festivalId: TownFestivalId;
  festivalName: string;
  day: number;
  season: TownSeasonType;
  costPaid: TownFestivalCost;
  shortfalls: readonly FestivalSupplyShortfall[];
  moraleBoost: number;
  effectiveMoraleApplied: number;
  unityBoost: number;
  neighborGoodwillDelta: number;
  invitedNeighborName: string | null;
  attendeeCount: number;
  attendanceRate: number;
  activeFestival: ActiveTownFestival | null;
  persistedBytes: number;
  summary: string;
  reason?: string;
}

function wave53TownSafeNum(value: unknown, fallback = 0): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function wave53TownSanitizePlainEnglish(input: string, fallback = ''): string {
  const cleaned = String(input ?? '')
    .replace(/\b([a-z][a-z0-9]*)_([a-z0-9_]+)\b/g, (_m, head: string, tail: string) =>
      `${head} ${tail.replace(/_/g, ' ')}`
        .split(' ')
        .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : ''))
        .join(' ')
    )
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
}

function wave53TownIsSeason(value: unknown): value is TownSeasonType {
  return value === 'spring' || value === 'summer' || value === 'autumn' || value === 'winter';
}

function wave53TownDeriveSeed(state: GameState): number {
  const base = `${state?.colonyName ?? 'Frontier'}|${state?.biome ?? 'temperate'}|${state?.pawns?.length ?? 0}`;
  return (hashSeed(base) || 5202) >>> 0;
}

function readExistingWave53TownMemoirsState(
  state: GameState
): LivingTownMemoirsState | null {
  const host = state as StateWithLivingTownMemoirs;
  const candidate: unknown = host.livingExpansion?.townMemoirs;
  if (!candidate) return null;

  if (typeof candidate === 'string') {
    const trimmed = candidate.trim();
    if (!trimmed.startsWith('{')) return null;
    try {
      return deserializeLivingTownMemoirs(trimmed);
    } catch {
      return null;
    }
  }

  if (typeof candidate === 'object' && !Array.isArray(candidate)) {
    const obj = candidate as Record<string, unknown>;
    if ('p' in obj && obj.p !== undefined) {
      try {
        if (typeof obj.p === 'string') {
          return deserializeLivingTownMemoirs(obj.p);
        }
        if (obj.p && typeof obj.p === 'object' && !Array.isArray(obj.p)) {
          const inner = obj.p as Record<string, unknown>;
          if (Array.isArray(inner.livingMemoirs) && Array.isArray(inner.memorialHall)) {
            return deserializeLivingTownMemoirs(
              serializeLivingTownMemoirs(inner as unknown as LivingTownMemoirsState)
            );
          }
          return deserializeLivingTownMemoirs(JSON.stringify(inner));
        }
      } catch {
        return null;
      }
    }
    if (Array.isArray(obj.lm) && Array.isArray(obj.st)) {
      try {
        return deserializeLivingTownMemoirs(JSON.stringify(obj));
      } catch {
        return null;
      }
    }
    if (Array.isArray(obj.livingMemoirs) && Array.isArray(obj.memorialHall)) {
      try {
        return deserializeLivingTownMemoirs(
          serializeLivingTownMemoirs(obj as unknown as LivingTownMemoirsState)
        );
      } catch {
        return null;
      }
    }
  }

  return null;
}

function resolveWave53TownEffectiveSeason(
  state: GameState,
  existing: LivingTownMemoirsState | null,
  day: number
): TownSeasonType {
  if (existing && existing.day >= day && wave53TownIsSeason(existing.season)) {
    return existing.season;
  }
  if (wave53TownIsSeason(state?.season)) {
    return state.season;
  }
  return resolveTownSeason(day).season;
}

function buildWave53FallbackTownMemoirsState(
  state: GameState,
  day: number,
  season: TownSeasonType
): LivingTownMemoirsState {
  return createLivingTownMemoirsState(wave53TownDeriveSeed(state), day, season);
}

function readWave53TownFestivalSupplyPool(state: GameState) {
  const res = (state?.resources ?? {}) as unknown as Record<string, unknown>;
  return createTownFestivalSupplyPool({
    meal: wave53TownSafeNum(res.meal, 0),
    wood: wave53TownSafeNum(res.wood, 0),
    silver: wave53TownSafeNum(res.silver, 0),
  });
}

function readWave53LivingParticipants(
  state: GameState
): Array<{ id: string; name: string }> {
  return (state?.pawns ?? [])
    .filter((p) => Boolean(p && p.faction === 'colony' && !p.dead))
    .slice()
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((p) => ({
      id: p.id,
      name: wave53TownSanitizePlainEnglish(p.name || 'Frontier Settler', 'Frontier Settler'),
    }));
}

function persistWave53TownMemoirsCompact(
  state: GameState,
  next: LivingTownMemoirsState
): number {
  const payloadObj = JSON.parse(serializeLivingTownMemoirs(next)) as Record<string, unknown>;
  const wrapped: CompactWave53TownMemoirsWrapper = {
    v: LIVING_TOWN_MEMOIRS_SAVE_VERSION,
    d: Math.max(1, Math.floor(next.day)),
    p: payloadObj,
  };

  const encoder = new TextEncoder();
  let bytes = encoder.encode(JSON.stringify(wrapped)).length;

  while (
    bytes >= WAVE53_TOWN_MEMOIRS_MAX_WRAPPER_BYTES &&
    Array.isArray(payloadObj.ch) &&
    payloadObj.ch.length > 0
  ) {
    payloadObj.ch.shift();
    bytes = encoder.encode(JSON.stringify(wrapped)).length;
  }

  const host = state as StateWithLivingTownMemoirs;
  if (!host.livingExpansion || typeof host.livingExpansion !== 'object') {
    host.livingExpansion = {};
  }
  host.livingExpansion.townMemoirs = wrapped;
  return bytes;
}

function recordWave53TownChronicle(
  state: GameState,
  title: string,
  detail: string
): void {
  const day = Math.max(1, Math.floor(wave53TownSafeNum(state?.day, 1)));
  const hour =
    typeof state?.hour === 'number' && Number.isFinite(state.hour) ? state.hour : 12;
  const hh = String(Math.floor(hour) % 24).padStart(2, '0');
  const mm = String(Math.floor((hour % 1) * 60)).padStart(2, '0');

  if (!Array.isArray(state.eventHistory)) state.eventHistory = [];
  const entryId = `town-${day}-${hashSeed(`${title}:${detail}:${state.eventHistory.length}`) % 99991}`;
  state.eventHistory.unshift({
    id: entryId,
    day,
    hour,
    severity: 'good',
    title,
    detail,
  });
  if (state.eventHistory.length > 60) state.eventHistory.length = 60;

  if (!Array.isArray(state.eventLog)) state.eventLog = [];
  state.eventLog.unshift(`D${day} ${hh}:${mm} — ${title}: ${detail}`);
  if (state.eventLog.length > 24) state.eventLog.length = 24;

  if (!Array.isArray(state.worldNews)) state.worldNews = [];
  const newsLine = `Day ${day}: ${title} — ${detail}`;
  if (state.worldNews[0] !== newsLine) {
    state.worldNews.unshift(newsLine);
    if (state.worldNews.length > 8) state.worldNews.length = 8;
  }
}

function buildWave53FestivalCardVm(
  town: Readonly<LivingTownMemoirsState>,
  festivalId: TownFestivalId,
  supplies: Readonly<TownFestivalCost>,
  participants: ReadonlyArray<{ id: string; name: string }>,
  day: number,
  season: TownSeasonType,
  unlocked: boolean,
  daysUntilUnlock: number
): Wave53TownFestivalCardVm {
  const spec = TOWN_FESTIVAL_CATALOG[festivalId];
  const costItems: Wave53FestivalCostItemVm[] = TOWN_FESTIVAL_RESOURCE_KEYS.map((key) => {
    const required = Math.max(0, Math.floor(spec.cost[key]));
    const available = Math.max(0, Math.floor(supplies[key]));
    return {
      key,
      label: TOWN_FESTIVAL_RESOURCE_LABELS[key],
      required,
      available,
      shortfall: Math.max(0, required - available),
    };
  });
  const costLabel = costItems.map((c) => `${c.required} ${c.label}`).join(', ');
  const cooldownRemaining = getFestivalCooldownRemaining(town, festivalId, day);
  const alreadyHostedThisYear =
    spec.category === 'seasonal' &&
    town.seasonFestivalsHostedThisYear.includes(spec.id as typeof town.seasonFestivalsHostedThisYear[number]);

  let canHost = false;
  let disabledReason: string | null = null;

  if (!unlocked) {
    disabledReason = `Unlocks Day ${WAVE53_TOWN_MEMOIRS_UNLOCK_DAY} (${daysUntilUnlock}d left)`;
  } else {
    const preflight = canHostTownFestival(town, festivalId, supplies, {
      day,
      season,
      participants,
      colonyPopulation: participants.length,
    });
    canHost = preflight.canHost;
    if (!preflight.canHost) {
      if (preflight.errorCode === 'insufficient_supplies' && preflight.shortfalls.length > 0) {
        disabledReason = `Need ${preflight.shortfalls.map((s) => `${s.missing} ${s.label}`).join(', ')}`;
      } else if (preflight.errorCode === 'on_cooldown') {
        disabledReason = `Cooldown (${preflight.cooldownRemaining}d left)`;
      } else if (preflight.errorCode === 'festival_already_active') {
        disabledReason = 'Festival underway today';
      } else if (preflight.errorCode === 'no_participants') {
        disabledReason = 'Need at least 1 living colonist';
      } else {
        disabledReason = wave53TownSanitizePlainEnglish(preflight.reason, 'Unavailable right now');
      }
    }
  }

  return {
    id: spec.id,
    name: spec.name,
    shortLabel: spec.shortLabel,
    category: spec.category,
    categoryLabel: spec.category === 'seasonal' ? 'Seasonal Grand Festival' : 'Milestone Ceremony',
    season: spec.season,
    seasonLabel: spec.season ? TOWN_SEASON_LABELS[spec.season] : null,
    description: wave53TownSanitizePlainEnglish(spec.description),
    cost: {
      meal: spec.cost.meal,
      wood: spec.cost.wood,
      silver: spec.cost.silver,
    },
    costItems,
    costLabel,
    moraleBoostLabel: `+${spec.baseMoraleBoost} Mood`,
    unityBoostLabel: `+${spec.baseUnityBoost} Unity`,
    neighborGoodwillLabel: `+${spec.neighborGoodwillBoost} Neighbor Goodwill`,
    cooldownRemaining,
    alreadyHostedThisYear,
    canHost,
    disabledReason,
  };
}

export function buildWave53TownMemoirsViewModel(
  state: GameState,
  colonistId: string
): Wave53TownMemoirsViewModel {
  const existing = readExistingWave53TownMemoirsState(state);
  const isLiveState = existing !== null;
  const day = Math.max(1, Math.floor(wave53TownSafeNum(state?.day, existing?.day ?? 1)));
  const effectiveSeason = resolveWave53TownEffectiveSeason(state, existing, day);
  const cal = resolveTownSeason(day, effectiveSeason);
  const town = existing ?? buildWave53FallbackTownMemoirsState(state, day, cal.season);

  const unlocked = day >= WAVE53_TOWN_MEMOIRS_UNLOCK_DAY;
  const daysUntilUnlock = unlocked ? 0 : Math.max(1, WAVE53_TOWN_MEMOIRS_UNLOCK_DAY - day);
  const lockedNotice = unlocked
    ? null
    : `Town Life Memoirs & Seasonal Grand Festivals unlock on Day ${WAVE53_TOWN_MEMOIRS_UNLOCK_DAY} (${daysUntilUnlock} day${daysUntilUnlock === 1 ? '' : 's'} remaining). Gather Meals, Wood, and Silver as your colonists begin recording frontier chapters.`;

  const supplies = readWave53TownFestivalSupplyPool(state);
  const participants = readWave53LivingParticipants(state);
  const summary = getLivingTownMemoirsSummary(town);

  const bio = getColonistBiography(town, colonistId);
  const fallbackPawn = (state?.pawns ?? []).find((p) => p && p.id === colonistId);
  const fallbackMemorial = (state?.memorials ?? []).find((m) => m && m.id === colonistId);
  const fallbackName = wave53TownSanitizePlainEnglish(
    fallbackPawn?.name ?? fallbackMemorial?.name ?? 'Frontier Settler',
    'Frontier Settler'
  );

  const selectedMemoir: Wave53SelectedMemoirVm = bio
    ? {
        hasMemoir: true,
        colonistId: bio.colonistId,
        colonistName: wave53TownSanitizePlainEnglish(bio.colonistName, fallbackName),
        status: bio.status,
        legacyTitle: wave53TownSanitizePlainEnglish(bio.legacyTitle, 'Frontier Settler'),
        joinedDay: bio.joinedDay,
        lastUpdatedDay: bio.lastUpdatedDay,
        honoredDay: bio.honoredDay,
        honorsCount: bio.honorsCount,
        chapters: bio.chapters.map((ch) => ({
          kind: ch.kind,
          label: wave53TownSanitizePlainEnglish(ch.label, MEMOIR_KIND_LABELS[ch.kind]),
          day: ch.day,
          detail: wave53TownSanitizePlainEnglish(ch.detail),
        })),
        notableHonorLabels: bio.notableHonorLabels.map((lbl) =>
          wave53TownSanitizePlainEnglish(lbl)
        ),
        epitaph: bio.epitaph ? wave53TownSanitizePlainEnglish(bio.epitaph) : null,
        narrative: wave53TownSanitizePlainEnglish(bio.narrative),
        emptyNotice: null,
      }
    : {
        hasMemoir: false,
        colonistId,
        colonistName: fallbackName,
        status: fallbackPawn?.dead || fallbackMemorial ? 'memorialized' : 'living',
        legacyTitle: 'Frontier Settler',
        joinedDay: Math.max(1, Math.floor(wave53TownSafeNum(fallbackPawn?.lifeStats?.joinedDay, 1))),
        lastUpdatedDay: day,
        honoredDay: null,
        honorsCount: 0,
        chapters: [],
        notableHonorLabels: [],
        epitaph: null,
        narrative: '',
        emptyNotice: !unlocked
          ? `Life-story memoir chapters begin recording on Day ${WAVE53_TOWN_MEMOIRS_UNLOCK_DAY} as ${fallbackName} earns frontier milestones.`
          : `No memoir chapters inscribed yet for ${fallbackName}. Future arrivals, graduations, weddings, masterworks, and battle honors will be chronicled here.`,
      };

  const memorialEpitaphs: Wave53MemorialEpitaphVm[] = listMemorialHallEpitaphs(town).map((ep) => ({
    colonistId: ep.colonistId,
    colonistName: wave53TownSanitizePlainEnglish(ep.colonistName, 'Fallen Settler'),
    legacyTitle: wave53TownSanitizePlainEnglish(ep.legacyTitle, 'Honored Settler'),
    joinedDay: ep.joinedDay,
    honoredDay: ep.honoredDay,
    honorsCount: ep.honorsCount,
    notableHonorLabels: ep.notableKinds.map((k) => MEMOIR_KIND_LABELS[k]),
    epitaph: wave53TownSanitizePlainEnglish(ep.epitaph),
  }));

  const rawActive =
    town.activeFestival && town.activeFestival.endsOnDay >= day ? town.activeFestival : null;
  const activeFestival: Wave53ActiveTownFestivalVm | null = rawActive
    ? {
        id: rawActive.id,
        name: wave53TownSanitizePlainEnglish(rawActive.name),
        categoryLabel:
          rawActive.category === 'seasonal' ? 'Seasonal Grand Festival' : 'Milestone Ceremony',
        seasonLabel: TOWN_SEASON_LABELS[rawActive.season],
        spectacleBanner: wave53TownSanitizePlainEnglish(rawActive.spectacleBanner),
        startedDay: rawActive.startedDay,
        endsOnDay: rawActive.endsOnDay,
        attendeeCount: rawActive.attendeeCount,
        attendanceRate: rawActive.attendanceRate,
        moraleBoost: rawActive.moraleBoost,
        unityBoost: rawActive.unityBoost,
        neighborGoodwillDelta: rawActive.neighborGoodwillDelta,
        invitedNeighborName: rawActive.invitedNeighborName
          ? wave53TownSanitizePlainEnglish(rawActive.invitedNeighborName)
          : null,
        featuredColonistNames: rawActive.featuredColonistNames.map((n) =>
          wave53TownSanitizePlainEnglish(n)
        ),
        honoreeNames: rawActive.honoreeNames.map((n) => wave53TownSanitizePlainEnglish(n)),
      }
    : null;

  const currentSeasonalId = getSeasonalFestivalForSeason(cal.season);
  const currentSeasonFestival = buildWave53FestivalCardVm(
    town,
    currentSeasonalId,
    supplies,
    participants,
    day,
    cal.season,
    unlocked,
    daysUntilUnlock
  );

  const milestoneCeremonies = MILESTONE_CEREMONY_IDS.map((ceremonyId) =>
    buildWave53FestivalCardVm(
      town,
      ceremonyId,
      supplies,
      participants,
      day,
      cal.season,
      unlocked,
      daysUntilUnlock
    )
  );

  return {
    isLiveState,
    day,
    minUnlockDay: WAVE53_TOWN_MEMOIRS_UNLOCK_DAY,
    unlocked,
    daysUntilUnlock,
    lockedNotice,
    season: cal.season,
    seasonLabel: cal.seasonLabel,
    year: cal.year,
    dayInSeason: cal.dayInSeason,
    supplies: {
      meal: supplies.meal,
      wood: supplies.wood,
      silver: supplies.silver,
    },
    participantCount: participants.length,
    activeFestival,
    currentSeasonFestival,
    milestoneCeremonies,
    totalFestivalsHosted: summary.totalFestivalsHosted,
    seasonalFestivalsHosted: summary.seasonalFestivalsHosted,
    milestoneCeremoniesHosted: summary.milestoneCeremoniesHosted,
    activeMoraleCapBonus: summary.activeMoraleCapBonus,
    livingMemoirCount: summary.livingMemoirCount,
    maxLivingMemoirs: MAX_LIVING_MEMOIRS,
    memorialEpitaphCount: summary.memorialEpitaphCount,
    maxMemorialEpitaphs: MAX_MEMORIAL_EPITAPHS,
    selectedMemoir,
    memorialEpitaphs,
    recentChronicle: summary.recentChronicle
      .slice(-3)
      .reverse()
      .map((line) => wave53TownSanitizePlainEnglish(line)),
    aiMindDigest: wave53TownSanitizePlainEnglish(summary.aiMindDigest),
  };
}

export function executeWave53HostTownFestival(
  state: GameState,
  festivalId: TownFestivalId,
  opts: { honoreeName?: string; inviteNeighbors?: boolean } = {}
): Wave53HostTownFestivalUiActionResult {
  const existing = readExistingWave53TownMemoirsState(state);
  const day = Math.max(1, Math.floor(wave53TownSafeNum(state?.day, existing?.day ?? 1)));
  const effectiveSeason = resolveWave53TownEffectiveSeason(state, existing, day);
  const cal = resolveTownSeason(day, effectiveSeason);
  const spec = TOWN_FESTIVAL_CATALOG[festivalId];
  const festivalName = spec ? spec.name : 'Unknown Festival';

  if (day < WAVE53_TOWN_MEMOIRS_UNLOCK_DAY) {
    const daysLeft = Math.max(1, WAVE53_TOWN_MEMOIRS_UNLOCK_DAY - day);
    const reason = `Town Festivals unlock on Day ${WAVE53_TOWN_MEMOIRS_UNLOCK_DAY} (${daysLeft} day${daysLeft === 1 ? '' : 's'} remaining).`;
    return {
      ok: false,
      errorCode: 'locked_day',
      festivalId,
      festivalName,
      day,
      season: cal.season,
      costPaid: { meal: 0, wood: 0, silver: 0 },
      shortfalls: [],
      moraleBoost: 0,
      effectiveMoraleApplied: 0,
      unityBoost: 0,
      neighborGoodwillDelta: 0,
      invitedNeighborName: null,
      attendeeCount: 0,
      attendanceRate: 0,
      activeFestival: null,
      persistedBytes: 0,
      summary: reason,
      reason,
    };
  }

  const working = existing ?? buildWave53FallbackTownMemoirsState(state, day, cal.season);
  const supplies = readWave53TownFestivalSupplyPool(state);
  const participants = readWave53LivingParticipants(state);
  const honorees = opts.honoreeName
    ? [wave53TownSanitizePlainEnglish(opts.honoreeName)]
    : undefined;

  const res = hostTownFestival(working, festivalId, supplies, {
    day,
    season: cal.season,
    participants,
    honorees,
    colonyPopulation: participants.length,
    inviteNeighbors: opts.inviteNeighbors !== false,
    colonyName: wave53TownSanitizePlainEnglish(state?.colonyName || 'Frontier Camp'),
  });

  const cleanSummary = wave53TownSanitizePlainEnglish(
    res.chronicleEntry || res.reason,
    `${festivalName} update.`
  );

  if (!res.ok) {
    return {
      ok: false,
      errorCode: res.errorCode,
      festivalId,
      festivalName: res.festivalName,
      day,
      season: res.season,
      costPaid: { meal: 0, wood: 0, silver: 0 },
      shortfalls: res.shortfalls,
      moraleBoost: 0,
      effectiveMoraleApplied: 0,
      unityBoost: 0,
      neighborGoodwillDelta: 0,
      invitedNeighborName: null,
      attendeeCount: 0,
      attendanceRate: 0,
      activeFestival: res.activeFestival,
      persistedBytes: 0,
      summary: cleanSummary,
      reason: cleanSummary,
    };
  }

  // Commit exact atomic supply deductions to state.resources
  state.resources.meal = Math.max(0, Math.floor(supplies.meal));
  state.resources.wood = Math.max(0, Math.floor(supplies.wood));
  state.resources.silver = Math.max(0, Math.floor(supplies.silver));

  const persistedBytes = persistWave53TownMemoirsCompact(state, working);
  recordWave53TownChronicle(state, `${res.festivalName} Hosted`, cleanSummary);

  return {
    ok: true,
    festivalId,
    festivalName: res.festivalName,
    day: res.day,
    season: res.season,
    costPaid: res.costPaid,
    shortfalls: [],
    moraleBoost: res.moraleBoost,
    effectiveMoraleApplied: res.effectiveMoraleApplied,
    unityBoost: res.unityBoost,
    neighborGoodwillDelta: res.neighborGoodwillDelta,
    invitedNeighborName: res.invitedNeighborName,
    attendeeCount: res.attendeeCount,
    attendanceRate: res.attendanceRate,
    activeFestival: res.activeFestival,
    persistedBytes,
    summary: cleanSummary,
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
  const selectedTab = React.useRef<HTMLButtonElement>(null);
  useEffect(() => {
    selectedTab.current?.scrollIntoView({block: 'nearest', inline: 'nearest'});
  }, [activeTab]);
  const quickActions = React.useRef<HTMLDivElement>(null);
  const [socialView, setSocialView] = useState<'list' | 'graph'>('list');
  const [showScoreBreakdown, setShowScoreBreakdown] = useState(false);
  const [helmetFeedback, setHelmetFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [townFestivalFeedback, setTownFestivalFeedback] = useState<{
    tone: 'good' | 'warn';
    text: string;
  } | null>(null);
  const [townMemoirTick, setTownMemoirTick] = useState(0);

  useEffect(() => {
    setActiveTab(initialTab ?? 'overview');
  }, [initialTab]);

  const livingColonists = residents(state);

  const pawn = state.pawns.find(p => p.id === pawnId) ?? livingColonists[0] ?? null;

  const [selectedPart, setSelectedPart] = useState<BodyPartId>(() =>
    pawn ? getDefaultSelectedLimb(pawn) : 'torso'
  );

  useEffect(() => {
    if (pawn) {
      setSelectedPart(getDefaultSelectedLimb(pawn));
    }
    setHelmetFeedback(null);
    setTownFestivalFeedback(null);
  }, [pawn?.id]);

  // Keyboard shortcuts: Escape to close, Left/Right to cycle living colonists
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if(e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]')) return;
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

  const arrived = hasArrived(state,pawn);
  const mentor = pawn.origin?.mentorId && (state.pawns.find(c=>c.id===pawn.origin?.mentorId) ??
    state.memorials?.find(m=>m.id===pawn.origin?.mentorId));
  const isColony = pawn.faction === 'colony';
  const isAliveColony = isColony && !pawn.dead;
  const isHardPaused = state.speed === 0 && !canApplyAidNow(state, pawn);
  const isMayor = Boolean(pawn.isMayor || state.mayorId === pawn.id);

  const hasHostiles = state.pawns.some(
    (p) => (p.faction === 'raider' || p.faction === 'animal') && !p.dead && !p.downed
  );
  const isRally = Boolean(state.rallyUntil && state.rallyUntil > state.gameTime);
  const expression = resolveExpression(pawn, hasHostiles, isRally);
  const expressionLabel = expression === 'sad' && (pawn.mourning?.until ?? 0) > state.gameTime
    ? 'Grieving' : EXPRESSION_LABELS[expression];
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
  const capacity = workCapacity(state, pawn, impairment);
  const derivedParts = deriveBodyPartsFromPawn(pawn);
  const selectedLivePart = pawn.bodyParts?.[selectedPart];
  const selectedDerived = derivedParts[selectedPart];

  const hasHealthAlert =
    !pawn.dead &&
    (pawn.downed ||
      pawn.bleeding > 0.05 ||
      Boolean(pawn.illness) ||
      impairment.woundedParts.length > 0);
  const soulModel = buildCharacterProfileSoulModel(state, pawn);
  const familyLineage = buildPawnFamilyLineageViewModel(state, pawn);
  const armorVm = buildColonistArmorUiViewModel(state, pawn);
  const gearMaintVm = buildGearMaintenanceUiViewModel(state, pawn);
  const townMemoirsVm = useMemo(
    () => buildWave53TownMemoirsViewModel(state, pawn.id),
    [state, pawn.id, townMemoirTick]
  );
  const handleHostTownFestival = (festivalId: TownFestivalId) => {
    const isMilestone = MILESTONE_CEREMONY_IDS.includes(
      festivalId as (typeof MILESTONE_CEREMONY_IDS)[number]
    );
    const res = executeWave53HostTownFestival(state, festivalId, {
      honoreeName: isMilestone ? pawn.name : undefined,
      inviteNeighbors: true,
    });
    setTownFestivalFeedback({
      tone: res.ok ? 'good' : 'warn',
      text: res.summary,
    });
    setTownMemoirTick((t) => t + 1);
    if (res.ok) onMutate();
  };
  const hasMindAlert =
    isAliveColony &&
    (pawn.mood < 35 || pawn.mentalBreakUntil > state.gameTime || soulModel.mind.stress >= 100);

  const capacityFirst = capacity.link==='quick' || capacity.link==='health' || hasMindAlert ||
    (pawn.mourning?.until??0)>state.gameTime || pawn.food<=14 || pawn.rest<20;

  const medkitCooldownLeft =
    pawn.medicalRecoveryUntil && pawn.medicalRecoveryUntil > state.gameTime
      ? Math.ceil(pawn.medicalRecoveryUntil - state.gameTime)
      : 0;
  const rescue = isAliveColony && !journey && urgentPatient(pawn) ? rescueLabel(state, pawn) : null;
  const needsMedical =
    isAliveColony &&
    (pawn.downed || pawn.bleeding > 0 || pawn.hp < pawn.maxHp || Boolean(pawn.illness));
  const stabilized = recovering(state, pawn);
  const recoveryLabel = pawn.downed && pawn.stabilizedWhileDown
    ? 'Stabilized · needs rescue'
    : `Ready in ${medkitCooldownLeft}s`;
  const medkitDisabled =
    Boolean(pawn.awayOnExpeditionId) ||
    !needsMedical ||
    isHardPaused ||
    state.resources.medicine < 1 ||
    stabilized;
  const medkitReason = !isAliveColony
    ? 'Cannot apply Field Medkit to this unit.'
    : !needsMedical
      ? `${pawn.name} has no active injuries or illness.`
      : isHardPaused
        ? 'Simulation is manually paused — unpause to apply Field Medkit.'
        : state.resources.medicine < 1
          ? 'No Medicine in colony stockpile.'
          : stabilized
            ? recoveryLabel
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
  const socialBonds = getColonistBonds(state, pawn.id);
  const seen = new Set(socialBonds.map(b => b.other.id));
  for (const col of livingColonists) {
    if (col.id !== pawn.id && !seen.has(col.id)) {
      socialBonds.push({ other:col, edge:getRelation(state,pawn.id,col.id) });
    }
  }
  const bondedPet = pawn.bondedPetId
    ? state.pawns.find(p => p.id === pawn.bondedPetId && !p.dead)
    : state.pawns.find(p => p.faction === 'pet' && !p.dead);
  const owedLifePawn = pawn.owedLifeTo ? state.pawns.find(p => p.id === pawn.owedLifeTo) : undefined;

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

  const definingMemory = pickLifeDefiningMemory(pawn.memories);
  const definingSharedPeers = definingMemory?.eventId ? state.pawns.filter(other =>
    other.id !== pawn.id && other.memories?.some(m => m.eventId === definingMemory.eventId)
  ).map(other => other.name) : [];
  const definingOtherPawn = definingMemory?.otherId
    ? state.pawns.find(other => other.id === definingMemory.otherId) : undefined;
  const timelineMemories = buildCoalescedTimelineMemories(pawn.memories ?? []);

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
    { id: 'mind', label: 'Mind & Memories', icon: <Brain className="w-3.5 h-3.5" />, alert: hasMindAlert },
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
      className="rf-modal-frame fixed inset-0 z-50 bg-[#0B1114]/82 flex items-center justify-center pointer-events-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`Character profile for ${pawn.name}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[900px] rf-modal-panel flex flex-col rounded-2xl rim-panel-warm overflow-hidden text-[#F1EDE2]">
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
              <span
                data-testid="profile-generation-stage-badge"
                className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-bold rf-nums whitespace-nowrap shrink-0 ${profileLifeStageBadgeClasses(
                  familyLineage.lifeStage
                )}`}
              >
                {familyLineage.badgeText}
              </span>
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

            <div
              data-testid="profile-header-subtitle"
              className="mt-1 flex items-center gap-1.5 flex-wrap text-[11px] text-[#BEC9CD]"
            >
              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#11191C]/80 border border-white/10 rf-nums font-semibold text-[#F1EDE2] whitespace-nowrap">
                Age {pawn.age ?? 28}
              </span>
              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#11191C]/80 border border-white/10 font-medium text-[#AEC0C1] whitespace-nowrap max-w-full truncate">
                {pawn.backstory || 'Frontier Settler'}
              </span>
              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#11191C]/80 border border-white/10 rf-nums font-medium text-[#AEC0C1] whitespace-nowrap">
                {arrived ? 'Joined Day ' + lifeStats.joinedDay : isColony ? 'On the way' : 'Visitor'}
              </span>
            </div>
            {pawn.origin && (
              <div className="mt-1 flex items-center gap-1.5 flex-wrap text-[11px] text-[#BEC9CD]">
                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#162226] border border-white/10 whitespace-nowrap max-w-full truncate">
                  Profession: {professionOf(pawn).name}
                </span>
                {mentor && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#162226] border border-white/10 whitespace-nowrap max-w-full truncate">
                    Mentor: {mentor.name}
                  </span>
                )}
                {pawn.origin.limitation !== 'none' && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#261F17] border border-[#F1A543]/35 text-[#F1A543] whitespace-nowrap max-w-full truncate">
                    Limitation: {limitationOf(pawn).name}
                  </span>
                )}
              </div>
            )}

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
                  {journey?.summary ?? restJobLabel(pawn)}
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
          className="flex items-center gap-1.5 px-3 py-2 bg-[#141E22] border-y border-white/10 overflow-x-auto touch-pan-x no-scrollbar shrink-0"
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
                ref={active ? selectedTab : undefined}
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
        <div key={pawn.id+activeTab} className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-4 space-y-4 bg-[#11191C]">
          {/* ======================== TAB 1: OVERVIEW ======================== */}
          {activeTab === 'overview' && (
            <>
              {!capacityFirst && <PersonalGoal state={state} pawn={pawn}/>}
              {isAliveColony && (
                <section aria-label="Work capacity" className="rounded-xl bg-[#1C282D] border border-white/10 px-3 py-2.5">
                  <div className="flex items-center justify-between flex-wrap gap-1">
                    <h3 className="rim-display text-sm font-bold uppercase tracking-wider text-[#E8AD55]">
                      Work capacity
                    </h3>
                    <strong className={`text-xs ${rescue ? 'text-[#ffaaa0]' : capacityFirst ? 'text-[#ffcd8c]' : 'text-[#9bdcd3]'}`}>{capacity.status}</strong>
                  </div>
                  <p className="text-sm text-[#F1EDE2] leading-snug mt-1.5">{capacity.reason}</p>
                  <p className="mt-2 text-[11px] text-[#AEC0C1]">Compared with full health</p>
                  <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-[#C2D4D4]">
                    {([
                      ['Work', impairment.workMult],
                      ['Move', impairment.moveMult],
                      ['Aim', impairment.accuracyMult],
                    ] as const).map(([label, rate]) => (
                      <span key={label} className="whitespace-nowrap">{label}{' '}
                        <b className={rate<1?'text-[#F9BD74]':'text-[#ccede4]'}>{Math.round(rate*100)}%</b>
                      </span>
                    ))}
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    {pawn.traitDesc && <details className="text-xs text-[#C2D4D4]">
                      <summary className="min-h-11 py-3 cursor-pointer">{pawn.trait}</summary>
                      <p className="pb-1">{pawn.traitDesc}</p>
                    </details>}
                    <button type="button" className="min-h-[44px] px-2 flex shrink-0 items-center gap-1 rounded-lg rim-btn-steel text-xs font-semibold"
                      onClick={()=>{
                        if (capacity.link==='quick') return quickActions.current?.scrollIntoView({block:'start'});
                        if (capacity.part) setSelectedPart(capacity.part);
                        setActiveTab(capacity.link);
                      }}>
                      {capacity.link==='quick'?'Quick actions':tabs.find(tab=>tab.id===capacity.link)?.label}
                      <ChevronRight size={14}/>
                    </button>
                  </div>
                </section>
              )}
              {capacityFirst && <PersonalGoal state={state} pawn={pawn}/>}
              {import.meta.env?.DEV && DevAIInspector && (
                <React.Suspense fallback={null}>
                  <DevAIInspector state={state} pawn={pawn} />
                </React.Suspense>
              )}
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
                        {formatMemoryKind(definingMemory)}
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
                              : 'Colony memory'}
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

              {/* Family Lineage, Mentorship & Named Family Heirlooms */}
              {familyLineage.hasLineageDetails && (
                <div
                  data-testid="profile-overview-lineage"
                  className="rounded-2xl bg-[#1C282D] border border-[#71BD88]/35 p-3.5 space-y-2.5 overflow-x-hidden"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h3 className="rim-display text-sm font-bold uppercase tracking-wider text-[#E8AD55] flex items-center gap-1.5">
                      <Users className="w-4 h-4 shrink-0 text-[#71BD88]" />
                      Family Lineage &amp; Heirlooms
                    </h3>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-bold rf-nums whitespace-nowrap shrink-0 ${profileLifeStageBadgeClasses(
                        familyLineage.lifeStage
                      )}`}
                    >
                      {familyLineage.badgeText}
                    </span>
                  </div>

                  {familyLineage.houseName && (
                    <div className="text-xs text-[#AEC0C1] break-words">
                      Frontier House:{' '}
                      <strong className="text-[#FFCA80]">{familyLineage.houseName}</strong>
                    </div>
                  )}

                  <div className="space-y-1.5 text-xs">
                    {familyLineage.parents.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[#AEC0C1] font-semibold">Parents:</span>
                        {familyLineage.parents.map((parent) =>
                          parent.selectable ? (
                            <button
                              key={parent.id}
                              type="button"
                              onClick={() => onSelectPawn(parent.id)}
                              className="min-h-[44px] px-2.5 rounded-xl rim-btn-steel text-xs font-semibold whitespace-nowrap shrink-0"
                            >
                              {parent.name}
                            </button>
                          ) : (
                            <span
                              key={parent.id}
                              className="px-2 py-0.5 rounded-md bg-[#11191C] border border-white/10 text-[#F1EDE2] font-semibold whitespace-nowrap shrink-0"
                            >
                              {parent.name}
                            </span>
                          )
                        )}
                      </div>
                    )}

                    {familyLineage.children.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[#AEC0C1] font-semibold">Children:</span>
                        {familyLineage.children.map((child) =>
                          child.selectable ? (
                            <button
                              key={child.id}
                              type="button"
                              onClick={() => onSelectPawn(child.id)}
                              className="min-h-[44px] px-2.5 rounded-xl rim-btn-steel text-xs font-semibold whitespace-nowrap shrink-0"
                            >
                              {child.name}
                            </button>
                          ) : (
                            <span
                              key={child.id}
                              className="px-2 py-0.5 rounded-md bg-[#11191C] border border-white/10 text-[#9CE3B2] font-semibold whitespace-nowrap shrink-0"
                            >
                              {child.name}
                            </span>
                          )
                        )}
                      </div>
                    )}

                    {familyLineage.mentor && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[#AEC0C1] font-semibold">Mentor:</span>
                        {familyLineage.mentor.selectable ? (
                          <button
                            type="button"
                            onClick={() => onSelectPawn(familyLineage.mentor!.id)}
                            className="min-h-[44px] px-2.5 rounded-xl rim-btn-steel text-xs font-semibold whitespace-nowrap shrink-0"
                          >
                            {familyLineage.mentor.name}
                            {familyLineage.mentor.skillLabel
                              ? ` · ${familyLineage.mentor.skillLabel}`
                              : ''}
                          </button>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md bg-[#11191C] border border-white/10 text-[#98DBEC] font-semibold whitespace-nowrap shrink-0">
                            {familyLineage.mentor.name}
                          </span>
                        )}
                      </div>
                    )}

                    {familyLineage.wards.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[#AEC0C1] font-semibold">Mentoring:</span>
                        {familyLineage.wards.map((ward) =>
                          ward.selectable ? (
                            <button
                              key={ward.id}
                              type="button"
                              onClick={() => onSelectPawn(ward.id)}
                              className="min-h-[44px] px-2.5 rounded-xl rim-btn-steel text-xs font-semibold whitespace-nowrap shrink-0"
                            >
                              {ward.name}
                              {ward.skillLabel ? ` · ${ward.skillLabel}` : ''}
                            </button>
                          ) : (
                            <span
                              key={ward.id}
                              className="px-2 py-0.5 rounded-md bg-[#11191C] border border-white/10 text-[#98DBEC] font-semibold whitespace-nowrap shrink-0"
                            >
                              {ward.name}
                            </span>
                          )
                        )}
                      </div>
                    )}

                    {familyLineage.namedHeirlooms.length > 0 && (
                      <div className="space-y-1 pt-1 border-t border-white/10">
                        {familyLineage.namedHeirlooms.map((item) => (
                          <div
                            key={item.id}
                            className="rounded-xl bg-[#11191C]/80 border border-[#E8AD55]/35 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-1.5 text-[11px]"
                          >
                            <div className="min-w-0 break-words">
                              <span className="inline-flex items-center gap-1 font-bold text-[#FFCA80]">
                                <Award className="w-3.5 h-3.5 shrink-0 text-[#E8AD55]" />
                                {item.itemName}
                              </span>
                              <span className="text-[#AEC0C1]">
                                {' '}
                                · {item.role === 'holder' ? 'Held heirloom' : `Held by ${item.ownerName}`}
                              </span>
                            </div>
                            <span className="text-[10px] text-[#AEC0C1] rf-nums whitespace-nowrap shrink-0">
                              Day {item.day}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Quick Actions */}
              <div ref={quickActions} className="rounded-2xl bg-[#1C282D] border border-white/10 p-3.5">
                <h3 className="rim-display text-sm font-bold uppercase tracking-wider text-[#E8AD55] mb-2.5">
                  Quick Actions
                </h3>
                {isAliveColony && pawn.drafted && <p className="text-xs text-[#C0D2D4] mb-3">
                  Tap an enemy to attack, or use Attack to advance.
                </p>}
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
                      <span>{pawn.drafted ? 'Back to work' : 'Hold position'}</span>
                    </button>
                  )}

                  {rescue && (
                    <button
                      type="button"
                      disabled={!rescue.button}
                      onClick={() => {
                        if (rescue?.button && commandRescuePawn(state, pawn.id, rescue.button === 'Release one medic')) onMutate();
                      }}
                      className="min-h-[44px] px-3 rounded-xl bg-[#71BD88]/20 border border-[#71BD88]/60 text-[#71BD88] hover:bg-[#71BD88]/30 text-xs font-bold flex items-center justify-center gap-1.5 transition"
                    >
                      <HeartPulse className="w-4 h-4" />
                      <span>{rescue?.button ?? rescue?.text}</span>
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
                      {!isHardPaused && stabilized && (
                        <span className="text-[11px] font-medium text-[#AEC0C1] rf-nums">
                          {recoveryLabel}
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

              {/* Wave 53 Quick Jump: Life-Story Memoirs & Town Festivals */}
              <div
                data-testid="wave53-overview-memoir-jump"
                className="rounded-2xl bg-[#1C282D] border border-[#E8AD55]/35 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 min-w-0"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#E8AD55]">
                    <BookOpen className="w-3.5 h-3.5 shrink-0" />
                    <span>Colonist Memoirs &amp; Town Festivals</span>
                  </div>
                  <p className="text-xs text-[#CBD8D9] break-words mt-0.5">
                    {townMemoirsVm.activeFestival
                      ? `${townMemoirsVm.activeFestival.spectacleBanner} underway today (+${townMemoirsVm.activeFestival.moraleBoost} Mood)`
                      : `${townMemoirsVm.selectedMemoir.legacyTitle} · ${townMemoirsVm.selectedMemoir.honorsCount} Lifetime Honor${townMemoirsVm.selectedMemoir.honorsCount === 1 ? '' : 's'} · ${townMemoirsVm.seasonLabel} Year ${townMemoirsVm.year}`}
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="wave53-open-memoirs-tab-btn"
                  onClick={() => setActiveTab('story')}
                  className="min-h-[44px] w-full sm:w-auto shrink-0 px-3.5 py-2 rounded-xl bg-amber-900/80 hover:bg-amber-800/90 border border-amber-400/55 text-xs font-extrabold text-[#F1EDE2] flex items-center justify-center gap-1.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>Open Memoirs &amp; Festivals</span>
                </button>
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
                      const hp = selectedLivePart?.hp ?? selectedDerived.hpPercent ?? 100;
                      const maxHp = selectedLivePart ? selectedLivePart.maxHp : 100;
                      const pct = Math.max(0, Math.min(100, (hp / Math.max(1, maxHp)) * 100));
                      const barColor = BODY_PART_STATUS_COLORS[selectedDerived.status];
                      return (
                        <div className="mb-3">
                          <div className="flex items-center justify-between text-xs mb-1">
                            <span className="text-[#AEC0C1]">Limb Integrity</span>
                            <span className="rf-nums font-bold text-[#F1EDE2]">
                              {Math.round(hp*10)/10} / {maxHp} HP ({Math.round(pct)}%)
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
                    {rescue && (
                      <button
                        type="button"
                        disabled={!rescue.button}
                        onClick={() => {
                          if (rescue?.button && commandRescuePawn(state, pawn.id, rescue.button === 'Release one medic')) onMutate();
                        }}
                        className="flex-1 min-w-[160px] min-h-[44px] px-4 rounded-xl bg-[#71BD88] text-[#11191C] hover:brightness-105 text-xs font-bold flex items-center justify-center gap-1.5 transition"
                      >
                        <HeartPulse className="w-4 h-4" />
                        <span>{rescue?.button ?? rescue?.text}</span>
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
                    Passion improves the chance to learn.
                  </div>
                </div>
              </div>

              {/* All 8 Skills */}
              <div className="rounded-2xl bg-[#1C282D] border border-white/10 p-3.5">
                <h3 className="rim-display text-sm font-bold uppercase tracking-wider text-[#E8AD55] mb-3">
                  Skills &amp; Passions
                </h3>
                <p className="mb-3 text-sm text-[#BEC9CD]">
                  Practice helps less with repetition. Each skill can grow once a day.
                  Above level 12, try a new project or a different challenge.
                </p>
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
                      1 is highest · A single active role takes priority
                    </span>
                  </div>
                  <div className="space-y-2">
                    <div className="rounded-xl border border-[#65B5CE]/50 p-2 space-y-1 text-xs">
                      <button type="button" className="w-full min-h-[44px] rounded-lg rim-btn-brass font-bold"
                        onClick={()=>{for(const role of ALL_ROLES) setPawnPriority(state,pawn.id,role,role==='researcher'?1:0);onMutate()}}>
                        {researchOnly(pawn)?'Research only · Active':'Research only'}
                      </button>
                      <p>{researchOnly(pawn)?deskStatus(state,pawn):'Sets Research to Top and switches other jobs off.'}</p>
                    </div>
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
                                  {['Off','1 Top','2 High','3 Mid','4 Low'][prio]}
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
              {isAliveColony && <WardrobePanel key={pawn.id} state={state} pawn={pawn} onMutate={onMutate}/>}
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

              {/* Combat Armor & Helmet Rack */}
              <div
                data-testid="profile-combat-armor-section"
                className="rounded-2xl bg-[#1C282D] border border-[#65B5CE]/45 p-3.5 space-y-3"
              >
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div className="min-w-0">
                    <h3 className="rim-display text-sm font-bold uppercase tracking-wider text-[#65B5CE] flex items-center gap-1.5">
                      <Shield className="w-4 h-4 shrink-0" />
                      <span>Combat Armor &amp; Helmet Rack</span>
                    </h3>
                    <p className="text-[11px] text-[#AEC0C1] mt-0.5">
                      Combines coat, torso vest, and helmet layers (up to {MAX_COMBAT_ARMOR_PCT}% cap).
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap rf-nums shrink-0">
                    <span
                      data-testid="profile-armor-total-badge"
                      className={`px-2 py-1 rounded-lg text-xs font-extrabold border ${
                        armorVm.totalArmorPct >= 35
                          ? 'bg-[#71BD88]/20 border-[#71BD88]/50 text-[#9CE3B2]'
                          : armorVm.totalArmorPct > 0
                            ? 'bg-[#65B5CE]/20 border-[#65B5CE]/50 text-[#98DBEC]'
                            : 'bg-[#11191C] border-white/10 text-[#AEC0C1]'
                      }`}
                    >
                      Total Armor {armorVm.totalArmorPct}%
                    </span>
                    <span
                      data-testid="profile-headshot-mitigation-badge"
                      className="px-2 py-1 rounded-lg text-xs font-bold bg-[#E8AD55]/15 border border-[#E8AD55]/45 text-[#FFE0A3]"
                    >
                      Headshot -{armorVm.headshotMitigationPct}%
                    </span>
                    {armorVm.accuracyBonusPct > 0 && (
                      <span className="px-2 py-1 rounded-lg text-xs font-bold bg-[#65B5CE]/15 border border-[#65B5CE]/45 text-[#98DBEC]">
                        +{armorVm.accuracyBonusPct}% Aim
                      </span>
                    )}
                    {gearMaintVm.allGearMaintained && (
                      <span
                        data-testid="profile-gear-maintained-badge"
                        className="px-2 py-1 rounded-lg text-xs font-bold bg-[#71BD88]/18 border border-[#71BD88]/45 text-[#9CE3B2]"
                      >
                        Gear Maintained
                      </span>
                    )}
                  </div>
                </div>

                {/* Armor Cap Progress Bar */}
                <div className="w-full h-2 rounded-full bg-[#11191C] border border-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${Math.min(100, Math.round((armorVm.totalArmorPct / MAX_COMBAT_ARMOR_PCT) * 100))}%`,
                      backgroundColor:
                        armorVm.totalArmorPct >= 35
                          ? '#71BD88'
                          : armorVm.totalArmorPct > 0
                            ? '#65B5CE'
                            : '#64748b',
                    }}
                  />
                </div>

                {/* 3-Layer Breakdown: Coat, Torso Vest, Helmet */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <div className="rounded-xl bg-[#11191C]/80 border border-white/10 p-2.5 flex flex-col justify-between gap-1.5 min-w-0">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center justify-between gap-1 text-[10px] uppercase tracking-wider text-[#AEC0C1] font-bold">
                        <span>Coat Layer</span>
                        <span className="rf-nums text-[#F1EDE2]">+{armorVm.coatArmorPct}%</span>
                      </div>
                      <div className="font-bold text-[#F1EDE2] truncate">{armorVm.coatLabel}</div>
                      {armorVm.coatConditionPct !== null && (
                        <div className="text-[11px] text-[#AEC0C1] rf-nums">
                          Condition {armorVm.coatConditionPct}%
                        </div>
                      )}
                      {armorVm.coatTattered && (
                        <div
                          data-testid="profile-tattered-coat-warning"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F1A543]/20 border border-[#F1A543]/50 text-[#FFD08A] text-[10px] font-bold"
                        >
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          <span>Tattered Coat (&lt;50% — half armor)</span>
                        </div>
                      )}
                    </div>

                    {isAliveColony && gearMaintVm.coatNeedsMend && (
                      <div className="space-y-1">
                        <button
                          type="button"
                          data-testid="profile-mend-coat-btn"
                          disabled={!gearMaintVm.canMendCoat}
                          title={
                            gearMaintVm.coatDisabledReason ??
                            `Mend coat for ${gearMaintVm.coatMendCostLabel}`
                          }
                          onClick={() => {
                            const res = mendColonistApparel(state, pawn.id);
                            if (res.ok) {
                              const paid = res.costPaid?.cloth
                                ? `${res.costPaid.cloth} Cloth`
                                : `${res.costPaid?.wood ?? 4} Wood`;
                              setHelmetFeedback({
                                ok: true,
                                text: `Mended ${gearMaintVm.coatName ?? 'coat'} to 100% using ${paid}.`,
                              });
                              onMutate();
                            } else {
                              setHelmetFeedback({
                                ok: false,
                                text:
                                  res.reason ??
                                  gearMaintVm.coatDisabledReason ??
                                  'Cannot mend coat right now.',
                              });
                            }
                          }}
                          className="min-h-[44px] w-full px-2.5 rounded-xl rim-btn-brass disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold transition flex items-center justify-center gap-1.5"
                        >
                          <Wrench className="w-3.5 h-3.5 shrink-0" />
                          <span>Mend Coat ({gearMaintVm.coatMendCostLabel})</span>
                        </button>
                        {gearMaintVm.coatDisabledReason && (
                          <div className="text-[10px] text-[#BEC9CD] leading-snug">
                            {gearMaintVm.coatDisabledReason}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl bg-[#11191C]/80 border border-white/10 p-2.5 space-y-1 min-w-0">
                    <div className="flex items-center justify-between gap-1 text-[10px] uppercase tracking-wider text-[#AEC0C1] font-bold">
                      <span>Torso Armor</span>
                      <span className="rf-nums text-[#71BD88]">+{armorVm.vestArmorPct}%</span>
                    </div>
                    <div className="font-bold text-[#F1EDE2] truncate">{armorVm.vestLabel}</div>
                    <div className="text-[11px] text-[#AEC0C1]">
                      Best non-stacking vest or mining rig applies.
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#11191C]/80 border border-white/10 p-2.5 flex flex-col justify-between gap-1.5 min-w-0">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center justify-between gap-1 text-[10px] uppercase tracking-wider text-[#AEC0C1] font-bold">
                        <span>Equipped Helmet</span>
                        <span className="rf-nums text-[#65B5CE]">+{armorVm.helmetArmorPct}%</span>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-[#F1EDE2] truncate">
                          {armorVm.helmetLabel}
                        </span>
                        {armorVm.helmetQualityLabel && (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              armorVm.helmetQuality === 'masterwork'
                                ? 'bg-[#E8AD55]/20 text-[#F0BE6A]'
                                : armorVm.helmetQuality === 'good'
                                  ? 'bg-[#71BD88]/20 text-[#9CE3B2]'
                                  : 'bg-white/10 text-[#AEC0C1]'
                            }`}
                          >
                            {armorVm.helmetQualityLabel}
                          </span>
                        )}
                      </div>
                      {armorVm.helmetConditionPct !== null && (
                        <div className="text-[11px] text-[#AEC0C1] rf-nums">
                          Condition {armorVm.helmetConditionPct}%
                          {armorVm.helmetDamaged ? ' · Damaged (half armor)' : ''}
                        </div>
                      )}
                    </div>

                    {isAliveColony && armorVm.helmetId && (
                      <div className="space-y-1.5">
                        {gearMaintVm.helmetNeedsRefurbish && (
                          <div className="space-y-1">
                            <button
                              type="button"
                              data-testid="profile-refurbish-helmet-btn"
                              disabled={!gearMaintVm.canRefurbishHelmet}
                              title={
                                gearMaintVm.helmetDisabledReason ??
                                `Refurbish helmet for ${gearMaintVm.helmetRefurbishCostLabel ?? ''}`
                              }
                              onClick={() => {
                                const res = refurbishColonistHelmet(state, pawn.id);
                                if (res.ok) {
                                  const paid = res.costPaid?.cloth
                                    ? `${res.costPaid.cloth} Cloth`
                                    : `${res.costPaid?.steel ?? 4} Steel`;
                                  setHelmetFeedback({
                                    ok: true,
                                    text: `Refurbished ${gearMaintVm.helmetName ?? 'helmet'} to 100% using ${paid}.`,
                                  });
                                  onMutate();
                                } else {
                                  setHelmetFeedback({
                                    ok: false,
                                    text:
                                      res.reason ??
                                      gearMaintVm.helmetDisabledReason ??
                                      'Cannot refurbish helmet right now.',
                                  });
                                }
                              }}
                              className="min-h-[44px] w-full px-2.5 rounded-xl rim-btn-brass disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold transition flex items-center justify-center gap-1.5"
                            >
                              <Wrench className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                Refurbish Helmet ({gearMaintVm.helmetRefurbishCostLabel})
                              </span>
                            </button>
                            {gearMaintVm.helmetDisabledReason && (
                              <div className="text-[10px] text-[#BEC9CD] leading-snug">
                                {gearMaintVm.helmetDisabledReason}
                              </div>
                            )}
                          </div>
                        )}
                        <button
                          type="button"
                          data-testid="helmet-unequip-btn"
                          disabled={Boolean(pawn.awayOnExpeditionId || state.gameOver || state.victory)}
                          onClick={() => {
                            if (equipColonistHelmet(state, pawn.id)) {
                              setHelmetFeedback({
                                ok: true,
                                text: `Stored ${armorVm.helmetLabel} on the armory helmet rack.`,
                              });
                              onMutate();
                            }
                          }}
                          className="min-h-[44px] w-full px-2.5 rounded-xl rim-btn-steel disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-semibold transition"
                        >
                          Unequip to Rack
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {helmetFeedback && (
                  <div
                    role="status"
                    className={`rounded-xl px-3 py-2 text-xs font-semibold border ${
                      helmetFeedback.ok
                        ? 'bg-[#172821] border-[#71BD88]/50 text-[#9CE3B2]'
                        : 'bg-[#2A1D1B] border-[#E56358]/50 text-[#FFB4AC]'
                    }`}
                  >
                    {helmetFeedback.text}
                  </div>
                )}

                {/* Armory Helmet Stash (Single-Custody Equip) */}
                <div data-testid="profile-helmet-stash" className="space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#E8AD55]">
                      Helmet Rack ({armorVm.stashHelmets.length} Stored)
                    </span>
                    <span className="text-[11px] text-[#AEC0C1]">
                      Swapping returns worn helmet to rack
                    </span>
                  </div>

                  {armorVm.stashHelmets.length === 0 ? (
                    <div className="rounded-xl bg-[#11191C]/75 border border-white/10 p-2.5 text-xs text-[#AEC0C1]">
                      No spare helmets stored on the armory rack. Craft a helmet below to equip this
                      colonist.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {armorVm.stashHelmets.map((item) => (
                        <div
                          key={item.id}
                          className="rounded-xl bg-[#11191C]/85 border border-white/10 p-2.5 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-bold text-[#F1EDE2]">{item.name}</span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                  item.quality === 'masterwork'
                                    ? 'bg-[#E8AD55]/20 text-[#F0BE6A]'
                                    : item.quality === 'good'
                                      ? 'bg-[#71BD88]/20 text-[#9CE3B2]'
                                      : 'bg-[#26363B] text-[#AEC0C1]'
                                }`}
                              >
                                {item.qualityLabel}
                              </span>
                              <span className="text-[11px] text-[#AEC0C1] rf-nums">
                                {item.conditionPct}%
                              </span>
                            </div>
                            <div className="text-[11px] text-[#AEC0C1] rf-nums mt-0.5">
                              +{item.armorPct}% Armor &middot; -{item.headshotMitigationPct}% Headshot
                              {item.accuracyBonusPct > 0 ? ` · +${item.accuracyBonusPct}% Aim` : ''}
                              {item.maker ? ` · Made by ${item.maker}` : ''}
                            </div>
                          </div>

                          {isAliveColony && (
                            <button
                              type="button"
                              data-testid={`helmet-equip-${item.id}`}
                              disabled={!item.canEquip}
                              onClick={() => {
                                if (equipColonistHelmet(state, pawn.id, item.id)) {
                                  setHelmetFeedback({
                                    ok: true,
                                    text: `Equipped ${item.qualityLabel} ${item.name} on ${pawn.name}.`,
                                  });
                                  onMutate();
                                } else {
                                  setHelmetFeedback({
                                    ok: false,
                                    text: 'Could not equip this helmet right now.',
                                  });
                                }
                              }}
                              className="min-h-[44px] px-3.5 rounded-xl rim-btn-brass disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold shrink-0 transition"
                            >
                              {armorVm.helmetId ? 'Swap' : 'Equip'}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Craft Helmet Bench */}
                <div data-testid="profile-helmet-craft" className="space-y-2 pt-1 border-t border-white/10">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#E8AD55] flex items-center gap-1.5">
                      <Hammer className="w-3.5 h-3.5 shrink-0" />
                      Craft Helmet
                    </span>
                    <span className="text-[11px] text-[#AEC0C1] rf-nums">
                      Cloth {Math.floor(state.wardrobe?.cloth ?? 0)} &middot; Steel{' '}
                      {Math.floor(state.resources.steel ?? 0)} &middot; Wood{' '}
                      {Math.floor(state.resources.wood ?? 0)}
                    </span>
                  </div>

                  <div className="space-y-2">
                    {armorVm.craftOptions.map((opt) => (
                      <div
                        key={opt.kind}
                        className={`rounded-xl border p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                          !opt.unlocked
                            ? 'bg-[#11191C]/50 border-white/5 opacity-85'
                            : 'bg-[#11191C]/85 border-white/10'
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-bold text-[#F1EDE2]">{opt.name}</span>
                            {opt.stashCount > 0 && (
                              <span className="text-[11px] text-[#71BD88] rf-nums font-semibold">
                                ({opt.stashCount} in rack)
                              </span>
                            )}
                            {!opt.unlocked && opt.lockedReason && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#F1A543]/15 border border-[#F1A543]/45 text-[#F1A543] text-[10px] font-semibold">
                                <Lock className="w-3 h-3 shrink-0" />
                                <span>{opt.lockedReason}</span>
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#AEC0C1] rf-nums">
                            +{opt.armorPct}% Armor &middot; -{opt.headshotMitigationPct}% Headshot
                            {opt.accuracyBonusPct > 0 ? ` · +${opt.accuracyBonusPct}% Aim` : ''}
                          </div>
                          <div className="text-[11px] text-[#BEC9CD] rf-nums">
                            Cost: <strong className="text-[#F1EDE2]">{opt.costSummary}</strong>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                          {isAliveColony && (
                            <button
                              type="button"
                              data-testid={`helmet-craft-equip-${opt.kind}`}
                              disabled={!opt.canCraft || Boolean(pawn.awayOnExpeditionId)}
                              title={opt.disabledReason ?? `Craft and equip ${opt.name}`}
                              onClick={() => {
                                const crafted = craftHelmet(state, opt.kind, pawn);
                                if (crafted) {
                                  equipColonistHelmet(state, pawn.id, crafted.id);
                                  setHelmetFeedback({
                                    ok: true,
                                    text: `Crafted and equipped ${formatHelmetQualityLabel(crafted.quality)} ${opt.name}.`,
                                  });
                                  onMutate();
                                } else {
                                  setHelmetFeedback({
                                    ok: false,
                                    text: opt.disabledReason ?? `Cannot craft ${opt.name} right now.`,
                                  });
                                }
                              }}
                              className="min-h-[44px] px-3 rounded-xl rim-btn-brass disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold transition"
                            >
                              Craft &amp; Equip
                            </button>
                          )}
                          <button
                            type="button"
                            data-testid={`helmet-craft-stash-${opt.kind}`}
                            disabled={!opt.canCraft}
                            title={opt.disabledReason ?? `Craft ${opt.name} to armory rack`}
                            onClick={() => {
                              const crafted = craftHelmet(state, opt.kind, isAliveColony ? pawn : undefined);
                              if (crafted) {
                                setHelmetFeedback({
                                  ok: true,
                                  text: `Crafted ${formatHelmetQualityLabel(crafted.quality)} ${opt.name} into the helmet rack.`,
                                });
                                onMutate();
                              } else {
                                setHelmetFeedback({
                                  ok: false,
                                  text: opt.disabledReason ?? `Cannot craft ${opt.name} right now.`,
                                });
                              }
                            }}
                            className="min-h-[44px] px-3 rounded-xl rim-btn-steel disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-semibold transition"
                          >
                            Craft Helmet
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Living Heirloom Provenance Card(s) */}
              <div
                data-testid="profile-heirloom-section"
                className="rounded-2xl bg-[#1C282D] border border-[#E8AD55]/45 p-3.5 space-y-3"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3 className="rim-display text-sm font-bold uppercase tracking-wider text-[#E8AD55] flex items-center gap-1.5">
                    <Award className="w-4 h-4 shrink-0" />
                    Living Heirloom Provenance
                  </h3>
                  {soulModel.equipment.kinMasterworkBonus && (
                    <span className="px-2 py-0.5 rounded-md bg-[#71BD88]/18 border border-[#71BD88]/45 text-[#9CE3B2] text-[11px] font-bold">
                      +{soulModel.equipment.kinMasterworkBonus.bonus} Mood ·{' '}
                      {soulModel.equipment.kinMasterworkBonus.reason}
                    </span>
                  )}
                </div>

                {soulModel.equipment.heirlooms.length === 0 ? (
                  <div className="rounded-xl bg-[#11191C]/75 border border-white/10 p-3 text-xs text-[#AEC0C1]">
                    Standard frontier issue equipped. Forged workshop weapons and modular gear gain
                    Maker&apos;s Marks, 7-tier quality ratings, kill deeds, and generational lineage
                    here.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {soulModel.equipment.heirlooms.map((item) => (
                      <div
                        key={item.itemId}
                        data-testid="profile-heirloom-card"
                        className="rounded-xl bg-gradient-to-br from-[#232F33] via-[#172126] to-[#11191C] border border-[#E8AD55]/40 p-3 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2 flex-wrap">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="rim-display text-base font-bold text-[#FFF5E2]">
                                {item.name}
                              </span>
                              <span
                                className="px-2 py-0.5 rounded-md text-[11px] font-bold border"
                                style={{
                                  color: item.qualityAccent,
                                  backgroundColor: `${item.qualityAccent}20`,
                                  borderColor: `${item.qualityAccent}55`,
                                }}
                              >
                                {item.qualityLabel}
                              </span>
                              <span className="px-2 py-0.5 rounded-md bg-[#26363B] border border-white/10 text-[11px] font-semibold text-[#D6E4E7]">
                                {item.heirloomTierLabel}
                              </span>
                              {item.inspired && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#F0BE6A]/20 border border-[#F0BE6A]/55 text-[#F0BE6A] text-[11px] font-bold">
                                  <Star className="w-3 h-3 fill-[#F0BE6A]" />
                                  Inspired
                                </span>
                              )}
                            </div>
                            <div className="mt-1 text-xs text-[#BEC9CD] flex items-center gap-2 flex-wrap rf-nums">
                              <span>
                                Maker&apos;s Mark:{' '}
                                <strong className="text-[#F1EDE2]">
                                  {item.makersMark ?? item.makerName}
                                </strong>
                              </span>
                              <span>&middot;</span>
                              <span>Crafted by {item.makerName}</span>
                              <span>&middot;</span>
                              <span>Day {item.craftedDay}</span>
                              {item.materialOrigin && (
                                <>
                                  <span>&middot;</span>
                                  <span>Origin: {item.materialOrigin}</span>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0 rf-nums">
                            <span className="px-2 py-1 rounded-lg bg-[#11191C] border border-[#E8AD55]/35 text-[11px] font-bold text-[#E8AD55]">
                              {item.killCount} {item.killCount === 1 ? 'Kill' : 'Kills'}
                            </span>
                            <span className="px-2 py-1 rounded-lg bg-[#11191C] border border-white/10 text-[11px] font-semibold text-[#AEC0C1]">
                              Renown {item.renownScore}
                            </span>
                          </div>
                        </div>

                        {/* Condition & Materials Row */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                          <div className="rounded-lg bg-[#11191C]/75 border border-white/5 px-2.5 py-1.5">
                            <div className="flex items-center justify-between text-[#AEC0C1] mb-1">
                              <span>Condition</span>
                              <span className="rf-nums font-bold text-[#F1EDE2]">
                                {item.condition}/{item.maxCondition} ({item.conditionPct}%)
                                {item.repairScars > 0
                                  ? ` · ${item.repairScars} repair ${item.repairScars === 1 ? 'scar' : 'scars'}`
                                  : ''}
                              </span>
                            </div>
                            <div className="w-full h-1.5 bg-[#26363B] rounded-full overflow-hidden">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${item.conditionPct}%`,
                                  backgroundColor:
                                    item.conditionPct >= 60
                                      ? '#71BD88'
                                      : item.conditionPct >= 30
                                        ? '#F1A543'
                                        : '#E56358',
                                }}
                              />
                            </div>
                          </div>

                          <div className="rounded-lg bg-[#11191C]/75 border border-white/5 px-2.5 py-1.5 flex flex-col justify-center">
                            <span className="text-[#8FA3A8] uppercase tracking-wider text-[10px] font-bold">
                              Materials
                            </span>
                            <span className="text-[#F1EDE2] font-medium truncate">
                              {item.materialsSummary}
                            </span>
                          </div>
                        </div>

                        {/* Modular Components */}
                        {item.components.length > 0 && (
                          <div data-testid="profile-heirloom-components">
                            <div className="text-[10px] uppercase tracking-wider text-[#8FA3A8] font-bold mb-1 flex items-center gap-1">
                              <Layers className="w-3 h-3 text-[#65B5CE]" />
                              Modular Components
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {item.components.map((comp) => (
                                <span
                                  key={`${comp.slot}_${comp.partId}`}
                                  className="px-2 py-0.5 rounded-lg bg-[#11191C]/90 border border-[#65B5CE]/30 text-[11px] text-[#D6EDF3]"
                                >
                                  <span className="text-[#8FA3A8]">
                                    {formatProfileToken(comp.slot)}:
                                  </span>{' '}
                                  <strong className="text-[#F1EDE2]">{comp.label}</strong>
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Recipient / Inheritance Bond */}
                        {item.bondSummary && (
                          <div className="rounded-lg bg-[#E8AD55]/10 border border-[#E8AD55]/35 px-2.5 py-1.5 text-[11px] text-[#FFE4B5]">
                            {item.bondSummary}
                          </div>
                        )}

                        {/* Kill Deeds & Notable Chronicle */}
                        {item.killDeeds.length > 0 && (
                          <div data-testid="profile-heirloom-deeds">
                            <div className="text-[10px] uppercase tracking-wider text-[#8FA3A8] font-bold mb-1">
                              Kill Deeds &amp; Chronicle ({item.killDeeds.length})
                            </div>
                            <ul className="space-y-1">
                              {item.killDeeds.slice(0, 4).map((deed, idx) => (
                                <li
                                  key={`${deed.day}_${idx}`}
                                  className="rounded-lg bg-[#11191C]/75 border border-white/5 px-2.5 py-1.5 text-[11px] text-[#F1EDE2] flex items-start justify-between gap-2"
                                >
                                  <span>
                                    <span className="text-[#E8AD55] font-bold rf-nums">
                                      Day {deed.day}
                                    </span>{' '}
                                    &middot; {deed.actorName}: {deed.summary}
                                  </span>
                                  <span className="shrink-0 text-[10px] uppercase tracking-wide text-[#AEC0C1]">
                                    {formatProfileToken(deed.kind)}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <WeaponOrders state={state} onChange={onMutate}/>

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
              {/* Wildermyth Bond Archetypes & Real Combat/Work Payoffs */}
              <div
                data-testid="profile-wildermyth-bonds"
                className="rounded-2xl bg-[#1C282D] border border-[#E8AD55]/40 p-3.5 space-y-3"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3 className="rim-display text-sm font-bold uppercase tracking-wider text-[#E8AD55] flex items-center gap-1.5">
                    <HeartHandshake className="w-4 h-4 shrink-0" />
                    Wildermyth Bonds &amp; Combat Payoffs ({soulModel.social.bondCards.length})
                  </h3>
                  {(soulModel.social.combatModifiers.triggers.length > 0 ||
                    soulModel.social.workModifiers.triggers.length > 0) && (
                    <span className="px-2 py-0.5 rounded-md bg-[#71BD88]/18 border border-[#71BD88]/45 text-[#9CE3B2] text-[11px] font-bold">
                      Active Nearby Payoffs
                    </span>
                  )}
                </div>

                {/* Live Aggregate Combat & Work Bond Modifiers Strip */}
                {(soulModel.social.combatModifiers.triggers.length > 0 ||
                  soulModel.social.workModifiers.triggers.length > 0) && (
                  <div
                    data-testid="profile-bond-modifiers-strip"
                    className="flex flex-wrap gap-1.5 text-[11px] rf-nums"
                  >
                    {soulModel.social.combatModifiers.accuracyBonus !== 0 && (
                      <span className="px-2 py-0.5 rounded-lg bg-[#11191C] border border-[#65B5CE]/40 text-[#98DBEC] font-bold">
                        {soulModel.social.combatModifiers.accuracyBonus > 0 ? '+' : ''}
                        {Math.round(soulModel.social.combatModifiers.accuracyBonus * 100)}% Combat Acc
                      </span>
                    )}
                    {soulModel.social.combatModifiers.defenseCoverBonus > 0 && (
                      <span className="px-2 py-0.5 rounded-lg bg-[#11191C] border border-[#71BD88]/40 text-[#9CE3B2] font-bold">
                        +{Math.round(soulModel.social.combatModifiers.defenseCoverBonus * 100)}% Cover
                      </span>
                    )}
                    {soulModel.social.combatModifiers.damageMultiplier > 1 && (
                      <span className="px-2 py-0.5 rounded-lg bg-[#B9382F]/25 border border-[#F08076]/55 text-[#FFB4AC] font-bold">
                        &times;{soulModel.social.combatModifiers.damageMultiplier.toFixed(2)} Vengeance Dmg
                      </span>
                    )}
                    {soulModel.social.combatModifiers.critBurstBonus > 0 && (
                      <span className="px-2 py-0.5 rounded-lg bg-[#F1A543]/18 border border-[#F1A543]/50 text-[#FFD08A] font-bold">
                        +{Math.round(soulModel.social.combatModifiers.critBurstBonus * 100)}% Rival Crit
                      </span>
                    )}
                    {soulModel.social.combatModifiers.stressResistanceBonus > 0 && (
                      <span className="px-2 py-0.5 rounded-lg bg-[#11191C] border border-[#65B5CE]/40 text-[#98DBEC] font-bold">
                        -{Math.round(soulModel.social.combatModifiers.stressResistanceBonus * 100)}% Combat Stress
                      </span>
                    )}
                    {soulModel.social.workModifiers.workSpeedBonus !== 0 && (
                      <span
                        className={`px-2 py-0.5 rounded-lg bg-[#11191C] border font-bold ${
                          soulModel.social.workModifiers.workSpeedBonus > 0
                            ? 'border-[#71BD88]/40 text-[#9CE3B2]'
                            : 'border-[#E56358]/45 text-[#FFB4AC]'
                        }`}
                      >
                        {soulModel.social.workModifiers.workSpeedBonus > 0 ? '+' : ''}
                        {Math.round(soulModel.social.workModifiers.workSpeedBonus * 100)}% Work Speed
                      </span>
                    )}
                    {soulModel.social.workModifiers.qualityShiftChance > 0 && (
                      <span className="px-2 py-0.5 rounded-lg bg-[#11191C] border border-[#E8AD55]/45 text-[#FFE0A3] font-bold">
                        +{Math.round(soulModel.social.workModifiers.qualityShiftChance * 100)}% Craft Quality
                      </span>
                    )}
                    {soulModel.social.combatModifiers.refusalRisk > 0 && (
                      <span className="px-2 py-0.5 rounded-lg bg-[#B9382F]/25 border border-[#E56358]/50 text-[#FFB4AC] font-bold">
                        {Math.round(soulModel.social.combatModifiers.refusalRisk * 100)}% Rival Refusal Risk
                      </span>
                    )}
                  </div>
                )}

                {soulModel.social.bondCards.length === 0 ? (
                  <div className="rounded-xl bg-[#11191C]/75 border border-white/10 p-3 text-xs text-[#AEC0C1]">
                    No forged Wildermyth bond archetypes yet. Shared fights, rescues, mentorship,
                    romance, and rivalries awaken Lovers, Blood Siblings, Sworn Rivals,
                    Mentor/Protege, and Friends payoffs here.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {soulModel.social.bondCards.map((card) => {
                      const style = profileArchetypeStyle(card.archetype);
                      return (
                        <div
                          key={card.other.id}
                          data-testid={`profile-bond-card-${card.archetype}`}
                          className="rounded-xl bg-[#11191C]/85 border p-3 space-y-2"
                          style={{ borderColor: style.border }}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <CharacterPortraitSVG
                                pawn={card.other}
                                size={38}
                                memorial={card.other.dead}
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-sm font-bold text-[#F1EDE2] truncate">
                                    {card.other.name}
                                  </span>
                                  <span
                                    className="px-2 py-0.5 rounded-md text-[11px] font-bold"
                                    style={{ color: style.color, backgroundColor: style.bg }}
                                  >
                                    {card.archetypeLabel} · Lv {card.level}
                                  </span>
                                </div>
                                <div className="mt-0.5 text-[11px] text-[#AEC0C1] rf-nums flex items-center gap-1.5 flex-wrap">
                                  <span className="whitespace-nowrap shrink-0">
                                    Opinion {card.opinion >= 0 ? `+${card.opinion}` : card.opinion}
                                  </span>
                                  <span>&middot;</span>
                                  <span className="whitespace-nowrap shrink-0">
                                    Compat{' '}
                                    {card.compatibility >= 0
                                      ? `+${card.compatibility.toFixed(1)}`
                                      : card.compatibility.toFixed(1)}
                                  </span>
                                  <span>&middot;</span>
                                  <span className="whitespace-nowrap shrink-0">
                                    Fascination {card.fascination.toFixed(1)}x
                                  </span>
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => onSelectPawn(card.other.id)}
                              className="min-h-[44px] px-2.5 rounded-xl rim-btn-steel text-xs font-semibold shrink-0 transition"
                            >
                              View
                            </button>
                          </div>

                          <div className="space-y-1 text-[11px] leading-snug pt-1 border-t border-white/10">
                            <div className="flex items-start gap-1.5">
                              <Swords
                                className="w-3.5 h-3.5 shrink-0 mt-0.5"
                                style={{ color: style.color }}
                              />
                              <span className="text-[#F1EDE2]">
                                <strong className="text-[#BEC9CD]">
                                  {card.activeCombatTriggers.length > 0 ? 'Combat (Active): ' : 'Combat: '}
                                </strong>
                                {card.combatPayoffSummary}
                              </span>
                            </div>
                            <div className="flex items-start gap-1.5">
                              <Wrench className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#65B5CE]" />
                              <span className="text-[#D6E4E7]">
                                <strong className="text-[#BEC9CD]">
                                  {card.activeWorkTriggers.length > 0 ? 'Work (Active): ' : 'Work: '}
                                </strong>
                                {card.workPayoffSummary}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Family Lineage, Mentorship & Named Family Heirlooms */}
              <div
                data-testid="profile-social-lineage"
                className="rounded-2xl bg-[#1C282D] border border-[#71BD88]/35 p-3.5 space-y-2.5 overflow-x-hidden"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3 className="rim-display text-sm font-bold uppercase tracking-wider text-[#E8AD55] flex items-center gap-1.5">
                    <Users className="w-4 h-4 shrink-0 text-[#71BD88]" />
                    Family Lineage &amp; Mentorship
                  </h3>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-bold rf-nums whitespace-nowrap shrink-0 ${profileLifeStageBadgeClasses(
                      familyLineage.lifeStage
                    )}`}
                  >
                    {familyLineage.badgeText}
                  </span>
                </div>

                {familyLineage.houseName && (
                  <div className="text-xs text-[#AEC0C1] break-words">
                    House: <strong className="text-[#FFCA80]">{familyLineage.houseName}</strong>
                  </div>
                )}

                {familyLineage.hasLineageDetails ? (
                  <div className="space-y-2 text-xs">
                    {familyLineage.parents.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[#AEC0C1] font-semibold">Parents:</span>
                        {familyLineage.parents.map((parent) =>
                          parent.selectable ? (
                            <button
                              key={parent.id}
                              type="button"
                              onClick={() => onSelectPawn(parent.id)}
                              className="min-h-[44px] px-2.5 rounded-xl rim-btn-steel text-xs font-semibold whitespace-nowrap shrink-0"
                            >
                              {parent.name}
                            </button>
                          ) : (
                            <span
                              key={parent.id}
                              className="px-2 py-0.5 rounded-md bg-[#11191C] border border-white/10 text-[#F1EDE2] font-semibold whitespace-nowrap shrink-0"
                            >
                              {parent.name}
                            </span>
                          )
                        )}
                      </div>
                    )}

                    {familyLineage.children.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[#AEC0C1] font-semibold">Children:</span>
                        {familyLineage.children.map((child) =>
                          child.selectable ? (
                            <button
                              key={child.id}
                              type="button"
                              onClick={() => onSelectPawn(child.id)}
                              className="min-h-[44px] px-2.5 rounded-xl rim-btn-steel text-xs font-semibold whitespace-nowrap shrink-0"
                            >
                              {child.name}
                            </button>
                          ) : (
                            <span
                              key={child.id}
                              className="px-2 py-0.5 rounded-md bg-[#11191C] border border-white/10 text-[#9CE3B2] font-semibold whitespace-nowrap shrink-0"
                            >
                              {child.name}
                            </span>
                          )
                        )}
                      </div>
                    )}

                    {familyLineage.mentor && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[#AEC0C1] font-semibold">Mentor:</span>
                        {familyLineage.mentor.selectable ? (
                          <button
                            type="button"
                            onClick={() => onSelectPawn(familyLineage.mentor!.id)}
                            className="min-h-[44px] px-2.5 rounded-xl rim-btn-steel text-xs font-semibold whitespace-nowrap shrink-0"
                          >
                            {familyLineage.mentor.name}
                            {familyLineage.mentor.skillLabel
                              ? ` · ${familyLineage.mentor.skillLabel}`
                              : ''}
                          </button>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md bg-[#11191C] border border-white/10 text-[#98DBEC] font-semibold whitespace-nowrap shrink-0">
                            {familyLineage.mentor.name}
                          </span>
                        )}
                      </div>
                    )}

                    {familyLineage.wards.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[#AEC0C1] font-semibold">Apprentices:</span>
                        {familyLineage.wards.map((ward) =>
                          ward.selectable ? (
                            <button
                              key={ward.id}
                              type="button"
                              onClick={() => onSelectPawn(ward.id)}
                              className="min-h-[44px] px-2.5 rounded-xl rim-btn-steel text-xs font-semibold whitespace-nowrap shrink-0"
                            >
                              {ward.name}
                              {ward.skillLabel ? ` · ${ward.skillLabel}` : ''}
                            </button>
                          ) : (
                            <span
                              key={ward.id}
                              className="px-2 py-0.5 rounded-md bg-[#11191C] border border-white/10 text-[#98DBEC] font-semibold whitespace-nowrap shrink-0"
                            >
                              {ward.name}
                            </span>
                          )
                        )}
                      </div>
                    )}

                    {familyLineage.namedHeirlooms.length > 0 && (
                      <div className="space-y-1.5 pt-1 border-t border-white/10">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-[#E8AD55]">
                          Named Family Heirlooms
                        </div>
                        {familyLineage.namedHeirlooms.map((item) => (
                          <div
                            key={item.id}
                            className="rounded-xl bg-[#11191C]/80 border border-[#E8AD55]/35 px-2.5 py-2 flex flex-wrap items-center justify-between gap-1.5 text-[11px]"
                          >
                            <div className="min-w-0 break-words">
                              <span className="inline-flex items-center gap-1 font-bold text-[#FFCA80]">
                                <Award className="w-3.5 h-3.5 shrink-0 text-[#E8AD55]" />
                                {item.itemName}
                              </span>
                              <span className="text-[#AEC0C1]">
                                {' '}
                                · {item.houseName}
                                {item.role === 'holder'
                                  ? item.partnerName
                                    ? ` · Honoring ${item.partnerName}`
                                    : ''
                                  : ` · Held by ${item.ownerName}`}
                              </span>
                            </div>
                            <span className="text-[10px] text-[#AEC0C1] rf-nums whitespace-nowrap shrink-0">
                              Day {item.day}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl bg-[#11191C]/75 border border-white/10 p-3 text-xs text-[#AEC0C1]">
                    No parent, child, mentorship, or named family heirloom links recorded yet.
                    Hearth life and kinship oaths build multi-generation ties here.
                  </div>
                )}
              </div>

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
                                    {pawn.familyIds?.includes(other.id) ? 'Family' :
                                      other.dead && edge.status === 'spouse' ? 'Late spouse' :
                                      other.dead && edge.status === 'lover' ? 'Late partner' : tag.label}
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
                                <div className="flex items-center gap-2 mt-1 flex-wrap">
                                  <span
                                    className="text-xs font-bold rf-nums whitespace-nowrap shrink-0"
                                    style={{ color: opinionColor }}
                                  >
                                    Opinion {opinionSign}
                                  </span>
                                  <div className="w-16 sm:w-24 h-1.5 bg-[#26363B] rounded-full overflow-hidden shrink-0">
                                    <div
                                      className="h-full rounded-full"
                                      style={{
                                        width: `${opinionPct}%`,
                                        backgroundColor: opinionColor,
                                      }}
                                    />
                                  </div>
                                  {edge.sharedEvents > 0 && (
                                    <span className="text-[11px] text-[#AEC0C1] rf-nums whitespace-nowrap shrink-0">
                                      {edge.sharedEvents} event{edge.sharedEvents > 1 ? 's' : ''}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => onSelectPawn(other.id)}
                              className="min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-semibold shrink-0 whitespace-nowrap transition"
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

              {/* Secrets & Leverage Hooks (societyLegacy16) */}
              <div
                data-testid="profile-secrets-hooks"
                className="rounded-2xl bg-[#1C282D] border border-[#A799D6]/40 p-3.5 space-y-3"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3 className="rim-display text-sm font-bold uppercase tracking-wider text-[#C7BCEE] flex items-center gap-1.5">
                    <KeyRound className="w-4 h-4 shrink-0 text-[#A799D6]" />
                    Secrets &amp; Leverage Hooks
                  </h3>
                  <div className="flex items-center gap-1.5 text-[11px] rf-nums">
                    <span className="px-2 py-0.5 rounded-md bg-[#11191C] border border-white/10 text-[#BEC9CD]">
                      {soulModel.social.secrets.length}{' '}
                      {soulModel.social.secrets.length === 1 ? 'Secret' : 'Secrets'}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-[#71BD88]/15 border border-[#71BD88]/35 text-[#9CE3B2]">
                      {soulModel.social.hooksHeld.length} Held
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-[#E56358]/15 border border-[#E56358]/35 text-[#FFB4AC]">
                      {soulModel.social.hooksAgainst.length} Against
                    </span>
                  </div>
                </div>

                {soulModel.social.secrets.length === 0 &&
                soulModel.social.hooksHeld.length === 0 &&
                soulModel.social.hooksAgainst.length === 0 ? (
                  <div className="rounded-xl bg-[#11191C]/75 border border-white/10 p-3 text-xs text-[#AEC0C1]">
                    No witnessed secrets or leverage hooks involve {pawn.name} yet. Eyewitnessed
                    misdeeds and whispered gossip create Weak and Strong hooks here.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {/* Witnessed & Known Secrets */}
                    {soulModel.social.secrets.length > 0 && (
                      <div data-testid="profile-witnessed-secrets" className="space-y-1.5">
                        <div className="text-[11px] uppercase tracking-wider text-[#AEC0C1] font-semibold flex items-center gap-1.5">
                          <Eye className="w-3.5 h-3.5 text-[#A799D6]" />
                          Witnessed &amp; Known Secrets ({soulModel.social.secrets.length})
                        </div>
                        {soulModel.social.secrets.map((sec) => (
                          <div
                            key={sec.id}
                            className="rounded-xl bg-[#11191C]/85 border border-white/10 p-2.5 space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="px-2 py-0.5 rounded-md bg-[#A799D6]/20 border border-[#A799D6]/45 text-[#DDD6F3] text-[11px] font-bold">
                                  {sec.kindLabel}
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                    sec.role === 'subject'
                                      ? 'bg-[#E56358]/20 text-[#FFB4AC]'
                                      : 'bg-[#65B5CE]/18 text-[#98DBEC]'
                                  }`}
                                >
                                  {sec.role === 'subject'
                                    ? `About ${pawn.name}`
                                    : `Witnessed on ${sec.subjectName}`}
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                    sec.revealedPublicly
                                      ? 'bg-[#F1A543]/20 text-[#FFD08A]'
                                      : 'bg-white/10 text-[#BEC9CD]'
                                  }`}
                                >
                                  {sec.revealedPublicly
                                    ? 'Publicly Exposed'
                                    : `Hidden · ${sec.knownByCount} know`}
                                </span>
                              </div>
                              <span className="text-[11px] font-bold text-[#F08076] rf-nums">
                                Severity {sec.severity}/100
                              </span>
                            </div>
                            <p className="text-xs text-[#F1EDE2] leading-snug">{sec.summary}</p>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Hooks Held By Colonist vs Against Colonist */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      <div data-testid="profile-hooks-held" className="space-y-1.5">
                        <div className="text-[11px] uppercase tracking-wider text-[#9CE3B2] font-semibold">
                          Hooks Held by {pawn.name} ({soulModel.social.hooksHeld.length})
                        </div>
                        {soulModel.social.hooksHeld.length === 0 ? (
                          <div className="rounded-xl bg-[#11191C]/65 border border-white/5 p-2.5 text-[11px] text-[#8FA3A8]">
                            Holds no active leverage hooks over other colonists.
                          </div>
                        ) : (
                          soulModel.social.hooksHeld.map((hook) => (
                            <div
                              key={hook.id}
                              className="rounded-xl bg-[#11191C]/85 border border-[#71BD88]/35 p-2.5 space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                                      hook.strength === 'strong'
                                        ? 'bg-[#E8AD55]/25 border border-[#E8AD55]/60 text-[#FFE0A3]'
                                        : 'bg-[#65B5CE]/20 border border-[#65B5CE]/45 text-[#98DBEC]'
                                    }`}
                                  >
                                    {hook.strength === 'strong' ? 'Strong Hook' : 'Weak Hook'}
                                  </span>
                                  <span className="text-xs font-bold text-[#F1EDE2] truncate">
                                    on {hook.counterpartName}
                                  </span>
                                </div>
                                {hook.counterpartLiving && (
                                  <button
                                    type="button"
                                    onClick={() => onSelectPawn(hook.counterpartId)}
                                    className="min-h-[44px] px-2.5 rounded-xl rim-btn-steel text-[11px] font-semibold shrink-0"
                                  >
                                    View
                                  </button>
                                )}
                              </div>
                              <p className="text-[11px] text-[#BEC9CD] leading-snug">
                                {hook.reason}
                              </p>
                              <div className="text-[10px] text-[#8FA3A8] rf-nums">
                                Formed Day {hook.formedDay} &middot; {hook.usesRemaining}/
                                {hook.maxUses} uses remaining
                              </div>
                            </div>
                          ))
                        )}
                      </div>

                      <div data-testid="profile-hooks-against" className="space-y-1.5">
                        <div className="text-[11px] uppercase tracking-wider text-[#FFB4AC] font-semibold">
                          Hooks Against {pawn.name} ({soulModel.social.hooksAgainst.length})
                        </div>
                        {soulModel.social.hooksAgainst.length === 0 ? (
                          <div className="rounded-xl bg-[#11191C]/65 border border-white/5 p-2.5 text-[11px] text-[#8FA3A8]">
                            No active leverage hooks held against {pawn.name}.
                          </div>
                        ) : (
                          soulModel.social.hooksAgainst.map((hook) => (
                            <div
                              key={hook.id}
                              className="rounded-xl bg-[#241717]/85 border border-[#E56358]/40 p-2.5 space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                                      hook.strength === 'strong'
                                        ? 'bg-[#B9382F]/35 border border-[#E56358]/65 text-[#FFB4AC]'
                                        : 'bg-[#F1A543]/20 border border-[#F1A543]/50 text-[#FFD08A]'
                                    }`}
                                  >
                                    {hook.strength === 'strong' ? 'Strong Hook' : 'Weak Hook'}
                                  </span>
                                  <span className="text-xs font-bold text-[#F1EDE2] truncate">
                                    held by {hook.counterpartName}
                                  </span>
                                </div>
                                {hook.counterpartLiving && (
                                  <button
                                    type="button"
                                    onClick={() => onSelectPawn(hook.counterpartId)}
                                    className="min-h-[44px] px-2.5 rounded-xl rim-btn-steel text-[11px] font-semibold shrink-0"
                                  >
                                    View
                                  </button>
                                )}
                              </div>
                              <p className="text-[11px] text-[#E6CBC2] leading-snug">
                                {hook.reason}
                              </p>
                              <div className="text-[10px] text-[#C9A69E] rf-nums">
                                Formed Day {hook.formedDay} &middot; {hook.usesRemaining}/
                                {hook.maxUses} uses remaining
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          {/* ======================== TAB 6: MIND & MEMORIES ======================== */}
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

                {/* 2. CK3 Stress (0..400 with 100/200/300/400 Thresholds) & DF Focus (0..100) */}
                <div
                  data-testid="profile-stress-focus-card"
                  className="rounded-2xl bg-[#1C282D] border border-white/10 p-3.5 space-y-3.5"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h3 className="rim-display text-sm font-bold uppercase tracking-wider text-[#E8AD55] flex items-center gap-1.5">
                      <Flame className="w-4 h-4 shrink-0" style={{ color: soulModel.mind.stressColor }} />
                      Stress &amp; Focus
                    </h3>
                    <span
                      data-testid="profile-stress-tier-badge"
                      className="px-2 py-0.5 rounded-md text-xs font-bold"
                      style={{
                        color: soulModel.mind.stressColor,
                        backgroundColor: `${soulModel.mind.stressColor}22`,
                      }}
                    >
                      {soulModel.mind.stressTier} · {soulModel.mind.stress}/400
                    </span>
                  </div>

                  {/* Live Stress 0..400 Meter with Threshold Markers (100 / 200 / 300 / 400) */}
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-semibold text-[#F1EDE2]">
                        CK3 Psychological Stress
                      </span>
                      <span className="rf-nums font-bold text-[#F1EDE2]">
                        {soulModel.mind.stress} / 400 (Level {soulModel.mind.stressLevel})
                      </span>
                    </div>
                    <div
                      data-testid="profile-stress-meter"
                      className="relative w-full h-3.5 bg-[#11191C] border border-white/10 rounded-full overflow-hidden"
                    >
                      <div
                        className="h-full rounded-full transition-all duration-200"
                        style={{
                          width: `${soulModel.mind.stressPct}%`,
                          backgroundColor: soulModel.mind.stressColor,
                        }}
                      />
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-[#F1A543]/80"
                        style={{ left: '25%' }}
                        title="100 — Coping Break"
                      />
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-[#F08076]/85"
                        style={{ left: '50%' }}
                        title="200 — Severe Crisis"
                      />
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-[#E56358]"
                        style={{ left: '75%' }}
                        title="300 — Trait Mutation & Rivalry Snap"
                      />
                    </div>
                    <div
                      data-testid="profile-stress-thresholds"
                      className="mt-1.5 grid grid-cols-4 gap-1 text-[10px] rf-nums text-[#AEC0C1]"
                    >
                      <span className={soulModel.mind.stress >= 100 ? 'text-[#F1A543] font-bold' : ''}>
                        100 · Coping
                      </span>
                      <span className={`text-center ${soulModel.mind.stress >= 200 ? 'text-[#F08076] font-bold' : ''}`}>
                        200 · Crisis
                      </span>
                      <span className={`text-center ${soulModel.mind.stress >= 300 ? 'text-[#E56358] font-bold' : ''}`}>
                        300 · Mutation
                      </span>
                      <span className={`text-right ${soulModel.mind.stress >= 400 ? 'text-[#E56358] font-bold' : ''}`}>
                        400 · Collapse
                      </span>
                    </div>

                    {(soulModel.mind.copingTraits.length > 0 ||
                      soulModel.mind.mutatedTraits.length > 0) && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {soulModel.mind.copingTraits.map((ct) => (
                          <span
                            key={ct}
                            className="px-2 py-0.5 rounded-md bg-[#F1A543]/15 border border-[#F1A543]/45 text-[#FFD08A] text-[11px] font-semibold"
                          >
                            Coping: {ct}
                          </span>
                        ))}
                        {soulModel.mind.mutatedTraits.map((mt) => (
                          <span
                            key={mt}
                            className="px-2 py-0.5 rounded-md bg-[#E56358]/20 border border-[#E56358]/50 text-[#FFB4AC] text-[11px] font-semibold"
                          >
                            Stress-Forged: {mt}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* DF Focus (0..100) Bar */}
                  <div className="pt-2.5 border-t border-white/10">
                    <div className="flex items-center justify-between gap-2 text-xs mb-1.5 flex-wrap">
                      <span className="font-semibold text-[#F1EDE2] flex items-center gap-1.5">
                        <Brain className="w-3.5 h-3.5 text-[#65B5CE]" />
                        Dwarf Fortress Focus
                      </span>
                      <span className="rf-nums text-[#AEC0C1]">
                        <strong className="text-[#F1EDE2]">{soulModel.mind.focus}%</strong>
                        {' · '}Work {soulModel.mind.focusWorkSpeedMult.toFixed(2)}x
                        {soulModel.mind.focusQualityShift !== 0
                          ? ` · ${soulModel.mind.focusQualityShift > 0 ? '+1' : '-1'} Craft Quality`
                          : ''}
                      </span>
                    </div>
                    <div
                      data-testid="profile-focus-meter"
                      className="w-full h-2.5 bg-[#11191C] border border-white/10 rounded-full overflow-hidden"
                    >
                      <div
                        className="h-full rounded-full transition-all duration-200"
                        style={{
                          width: `${soulModel.mind.focus}%`,
                          backgroundColor: soulModel.mind.focusColor,
                        }}
                      />
                    </div>
                    <p className="mt-1 text-[11px] text-[#8FA3A8]">
                      Daily comfort, joy, rest, and social needs shift Focus first, acting as an
                      early warning before Stress breaks.
                    </p>
                  </div>
                </div>

                {/* 3. All 8 CK3 Personality Vector Bidirectional Bars (-100..+100) */}
                <div
                  data-testid="profile-personality-vectors"
                  className="rounded-2xl bg-[#1C282D] border border-white/10 p-3.5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h3 className="rim-display text-sm font-bold uppercase tracking-wider text-[#E8AD55] flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 shrink-0" />
                      Personality Vectors (8 Axes)
                    </h3>
                    <span className="text-[11px] text-[#AEC0C1]">
                      -100 to +100 · Shapes Stress &amp; Compatibility
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {soulModel.mind.vectors.map((vec) => {
                      const isPositive = vec.value >= 0;
                      const barColor = isPositive ? '#65B5CE' : '#F1A543';
                      return (
                        <div
                          key={vec.axis}
                          data-testid={`profile-vector-${vec.axis}`}
                          className="rounded-xl bg-[#11191C]/80 border border-white/10 px-3 py-2 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span
                              className={
                                !isPositive ? 'font-bold text-[#FFD08A]' : 'text-[#8FA3A8]'
                              }
                            >
                              {vec.negLabel}
                            </span>
                            <span className="rf-nums font-bold text-[#F1EDE2]">
                              {vec.activeLabel} {vec.signedText}
                            </span>
                            <span
                              className={
                                isPositive ? 'font-bold text-[#98DBEC]' : 'text-[#8FA3A8]'
                              }
                            >
                              {vec.posLabel}
                            </span>
                          </div>

                          <div className="relative w-full h-2 bg-[#26363B] rounded-full overflow-hidden">
                            <div
                              className="absolute top-0 bottom-0 left-1/2 w-px bg-white/40 z-10"
                              aria-hidden="true"
                            />
                            <div
                              className="absolute top-0 bottom-0 rounded-full transition-all duration-200"
                              style={{
                                left: `${vec.barLeftPct}%`,
                                width: `${Math.max(2, vec.barWidthPct)}%`,
                                backgroundColor: barColor,
                              }}
                            />
                          </div>

                          {vec.shift !== 0 && (
                            <div className="text-[10px] text-[#AEC0C1] rf-nums">
                              Lived shift: {vec.shift > 0 ? `+${vec.shift}` : vec.shift} from
                              memories &amp; trauma
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 4. DF 8+8 Categorized Memory Ring (Permanent Core vs Short-Term) */}
                <div
                  data-testid="profile-memory-ring"
                  className="rounded-2xl bg-[#1C282D] border border-white/10 p-3.5 space-y-3.5"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h3 className="rim-display text-sm font-bold uppercase tracking-wider text-[#E8AD55] flex items-center gap-1.5 whitespace-nowrap">
                      <Star className="w-4 h-4 shrink-0 text-[#E8AD55] fill-[#E8AD55]" />
                      <span>Memory Ring (8+8)</span>
                    </h3>
                    <span className="text-[11px] text-[#AEC0C1] rf-nums whitespace-nowrap shrink-0">
                      {soulModel.mind.coreMemories.length}/8 Core &middot;{' '}
                      {soulModel.mind.shortTermMemories.length}/8 Short-Term
                    </span>
                  </div>

                  {/* Permanent Core Memories (Gold Star) */}
                  <div data-testid="profile-core-memories" className="space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#E8AD55]">
                      <Star className="w-3.5 h-3.5 text-[#E8AD55] fill-[#E8AD55] shrink-0" />
                      <span>
                        Permanent Core Memories ({soulModel.mind.coreMemories.length}/8)
                      </span>
                    </div>
                    {soulModel.mind.coreMemories.length === 0 ? (
                      <div className="rounded-xl bg-[#11191C]/70 border border-white/5 px-3 py-2.5 text-xs text-[#8FA3A8]">
                        No permanent core memories formed yet. High-intensity rescues, triumphs,
                        weddings, betrayals, and crises permanently shape personality here.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {soulModel.mind.coreMemories.map((mem) => (
                          <div
                            key={mem.id}
                            className="rounded-xl bg-gradient-to-br from-[#282B24] via-[#1B2324] to-[#11191C] border border-[#E8AD55]/50 p-2.5 space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#F0BE6A]">
                                <Star className="w-3 h-3 text-[#E8AD55] fill-[#E8AD55] shrink-0" />
                                <span>{mem.categoryLabel}</span>
                                {mem.count > 1 && (
                                  <span className="px-1 py-0.2 rounded bg-[#E8AD55]/20 text-[10px] rf-nums">
                                    &times;{mem.count}
                                  </span>
                                )}
                              </span>
                              <span className="text-[10px] text-[#AEC0C1] rf-nums">
                                Day {mem.day} · Int {mem.intensity}
                              </span>
                            </div>
                            <p className="text-xs text-[#FFF6E6] leading-snug">{mem.summary}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Short-Term Memories */}
                  <div
                    data-testid="profile-short-term-memories"
                    className="pt-2.5 border-t border-white/10 space-y-2"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#98DBEC]">
                      <Clock className="w-3.5 h-3.5 text-[#65B5CE] shrink-0" />
                      <span>
                        Short-Term Memories ({soulModel.mind.shortTermMemories.length}/8)
                      </span>
                    </div>
                    {soulModel.mind.shortTermMemories.length === 0 ? (
                      <div className="rounded-xl bg-[#11191C]/70 border border-white/5 px-3 py-2.5 text-xs text-[#8FA3A8]">
                        No short-term categorized memories recorded yet.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {soulModel.mind.shortTermMemories.map((mem) => (
                          <div
                            key={mem.id}
                            className="rounded-xl bg-[#11191C]/80 border border-white/10 p-2.5 space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#98DBEC]">
                                <span>{mem.categoryLabel}</span>
                                {mem.count > 1 && (
                                  <span className="px-1 rounded bg-[#65B5CE]/20 text-[10px] rf-nums">
                                    &times;{mem.count}
                                  </span>
                                )}
                                {mem.promotedToCore && (
                                  <Star
                                    className="w-3 h-3 text-[#E8AD55] fill-[#E8AD55] shrink-0"
                                    aria-label="Promoted to Core Memory"
                                  />
                                )}
                              </span>
                              <span
                                className={`text-[10px] font-bold rf-nums ${
                                  mem.valence >= 0 ? 'text-[#71BD88]' : 'text-[#F08076]'
                                }`}
                              >
                                Day {mem.day} · {mem.valence >= 0 ? `+${mem.valence}` : mem.valence}
                              </span>
                            </div>
                            <p className="text-xs text-[#D6E4E7] leading-snug">{mem.summary}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* 5. Collapsible Secondary Utility AI Score Breakdown */}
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
                          `${pawn.name} is currently performing "${restJobLabel(pawn)}". Decision trace updates on the next AI evaluation tick.`}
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
                        {formatMemoryKind(definingMemory)}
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
                        >
                          <Link2 className="w-3.5 h-3.5" />
                          <span>
                            Colony memory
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
                  {timelineMemories.length > 0 && <span className="text-[11px] text-[#AEC0C1] rf-nums">
                    {timelineMemories.length} recorded{' '}
                    {timelineMemories.length === 1 ? 'entry' : 'entries'}
                  </span>}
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
                                {formatMemoryKind(mem)}
                              </span>
                              {isDefining && (
                                <span className="px-1.5 py-0.5 rounded bg-[#E8AD55]/20 border border-[#E8AD55]/45 text-[#E8AD55] text-[10px] font-bold uppercase tracking-wide">
                                  Defining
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
                                  Colony memory
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {arrived && <div className="relative">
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
                  </div>}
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

              {/* ============================================================== */}
              {/* WAVE 53 TRACK 2: COLONIST MEMOIRS, MEMORIAL HALL & FESTIVALS   */}
              {/* ============================================================== */}
              <section
                data-testid="wave53-town-memoirs-panel"
                className="rounded-2xl bg-[#101824] border border-amber-400/45 p-3.5 space-y-3 min-w-0"
              >
                {/* Header */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.14em] text-amber-300">
                      <BookOpen className="w-3.5 h-3.5 shrink-0" />
                      <span>Colonist Life-Story Memoirs &amp; Town Festivals</span>
                    </div>
                    <h3 className="rim-display text-base sm:text-lg font-bold text-[#F1EDE2] break-words">
                      {townMemoirsVm.selectedMemoir.colonistName} ·{' '}
                      {townMemoirsVm.selectedMemoir.legacyTitle}
                    </h3>
                    <p className="text-xs text-[#9FB4C2] break-words mt-0.5">
                      {townMemoirsVm.seasonLabel} Year {townMemoirsVm.year} · Day{' '}
                      {townMemoirsVm.day} · {townMemoirsVm.livingMemoirCount}/
                      {townMemoirsVm.maxLivingMemoirs} Living Memoirs
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <span
                      data-testid="wave53-memoir-honors-badge"
                      className="px-2.5 py-1 rounded-full text-xs font-extrabold bg-amber-950/85 text-amber-200 border border-amber-400/55"
                    >
                      {townMemoirsVm.selectedMemoir.honorsCount} Lifetime Honor
                      {townMemoirsVm.selectedMemoir.honorsCount === 1 ? '' : 's'}
                    </span>
                    <span
                      data-testid="wave53-season-badge"
                      className="px-2.5 py-1 rounded-full text-xs font-extrabold bg-indigo-950/80 text-indigo-200 border border-indigo-400/55"
                    >
                      {townMemoirsVm.seasonLabel} · Year {townMemoirsVm.year}
                    </span>
                    {townMemoirsVm.activeMoraleCapBonus > 0 && (
                      <span
                        data-testid="wave53-town-spirit-badge"
                        className="px-2.5 py-1 rounded-full text-xs font-extrabold bg-emerald-950/80 text-emerald-200 border border-emerald-400/55"
                      >
                        Town Spirit +{townMemoirsVm.activeMoraleCapBonus} Mood
                      </span>
                    )}
                  </div>
                </div>

                {/* Feedback Banner */}
                {townFestivalFeedback && (
                  <div
                    data-testid="wave53-town-festival-feedback"
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold break-words ${
                      townFestivalFeedback.tone === 'good'
                        ? 'bg-emerald-950/75 border-emerald-500/55 text-emerald-100'
                        : 'bg-amber-950/75 border-amber-500/55 text-amber-100'
                    }`}
                  >
                    {townFestivalFeedback.text}
                  </div>
                )}

                {/* Day 1-7 Locked Notice */}
                {!townMemoirsVm.unlocked && townMemoirsVm.lockedNotice && (
                  <div
                    data-testid="wave53-town-locked-notice"
                    className="rounded-xl bg-slate-900/85 border border-amber-500/40 px-3 py-2.5 flex items-start gap-2 min-w-0"
                  >
                    <Lock className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                    <p className="text-xs text-amber-100/95 break-words">
                      {townMemoirsVm.lockedNotice}
                    </p>
                  </div>
                )}

                {/* PART A: SELECTED COLONIST LIFE-STORY MEMOIR */}
                <div
                  data-testid="wave53-colonist-memoir-section"
                  className="rounded-xl bg-[#0F1724] border border-slate-700/75 p-3 space-y-2.5 min-w-0"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-200">
                      <Award className="w-3.5 h-3.5 shrink-0" />
                      <span>Life-Story Memoir Chapters</span>
                    </div>
                    <span className="text-[11px] font-bold text-slate-300 shrink-0">
                      Joined Day {townMemoirsVm.selectedMemoir.joinedDay} ·{' '}
                      {townMemoirsVm.selectedMemoir.chapters.length} Recorded Chapter
                      {townMemoirsVm.selectedMemoir.chapters.length === 1 ? '' : 's'}
                    </span>
                  </div>

                  {townMemoirsVm.selectedMemoir.hasMemoir ? (
                    <div className="space-y-2 min-w-0">
                      {townMemoirsVm.selectedMemoir.narrative && (
                        <p className="text-xs text-[#CBD8D9] break-words leading-relaxed">
                          {townMemoirsVm.selectedMemoir.narrative}
                        </p>
                      )}

                      {townMemoirsVm.selectedMemoir.notableHonorLabels.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 min-w-0">
                          {townMemoirsVm.selectedMemoir.notableHonorLabels.map((lbl) => (
                            <span
                              key={lbl}
                              className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-950/80 text-amber-200 border border-amber-400/45"
                            >
                              {lbl}
                            </span>
                          ))}
                        </div>
                      )}

                      {townMemoirsVm.selectedMemoir.epitaph && (
                        <div className="rounded-lg bg-[#141F2E] border border-amber-400/40 px-3 py-2 text-xs italic text-amber-100 break-words">
                          &ldquo;{townMemoirsVm.selectedMemoir.epitaph}&rdquo;
                        </div>
                      )}

                      {townMemoirsVm.selectedMemoir.chapters.length > 0 && (
                        <div
                          data-testid="wave53-memoir-chapters-list"
                          className="grid grid-cols-1 gap-2 min-w-0"
                        >
                          {townMemoirsVm.selectedMemoir.chapters.map((ch, idx) => (
                            <div
                              key={`${ch.kind}-${ch.day}-${idx}`}
                              className="rounded-lg bg-[#141F2E] border border-slate-700/70 px-3 py-2 space-y-1 min-w-0"
                            >
                              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                                <span className="text-xs font-extrabold text-amber-200 break-words">
                                  {ch.label}
                                </span>
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-900/85 text-slate-200 border border-slate-600/60 self-start sm:self-center shrink-0">
                                  Day {ch.day}
                                </span>
                              </div>
                              <p className="text-xs text-[#F1EDE2] break-words">{ch.detail}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div
                      data-testid="wave53-memoir-empty-state"
                      className="rounded-lg bg-[#141F2E] border border-slate-700/70 px-3 py-2.5 text-xs text-[#B3C4D0] break-words"
                    >
                      {townMemoirsVm.selectedMemoir.emptyNotice}
                    </div>
                  )}
                </div>

                {/* PART B: MEMORIAL HALL EPITAPHS ARCHIVE */}
                <div
                  data-testid="wave53-memorial-hall-section"
                  className="rounded-xl bg-[#0F1724] border border-slate-700/75 p-3 space-y-2.5 min-w-0"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-200">
                      <Crown className="w-3.5 h-3.5 shrink-0" />
                      <span>Memorial Hall Epitaphs</span>
                    </div>
                    <span className="text-[11px] font-bold text-slate-300 shrink-0">
                      {townMemoirsVm.memorialEpitaphCount}/{townMemoirsVm.maxMemorialEpitaphs}{' '}
                      Inscribed
                    </span>
                  </div>

                  {townMemoirsVm.memorialEpitaphs.length > 0 ? (
                    <div className="grid grid-cols-1 gap-2 min-w-0">
                      {townMemoirsVm.memorialEpitaphs.map((ep) => (
                        <div
                          key={ep.colonistId}
                          data-testid={`wave53-memorial-epitaph-${ep.colonistId}`}
                          className="rounded-xl bg-[#141F2E] border border-amber-400/35 p-3 space-y-1.5 min-w-0"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                            <div className="min-w-0">
                              <span className="text-xs font-extrabold text-[#F1EDE2] break-words">
                                {ep.colonistName}
                              </span>
                              <span className="text-[11px] font-semibold text-amber-200 break-words">
                                {' '}
                                · {ep.legacyTitle}
                              </span>
                            </div>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-900/85 text-amber-200 border border-amber-400/40 self-start sm:self-center shrink-0">
                              Day {ep.joinedDay} – Day {ep.honoredDay} · {ep.honorsCount} Honor
                              {ep.honorsCount === 1 ? '' : 's'}
                            </span>
                          </div>
                          <p className="text-xs italic text-[#F1EDE2]/95 break-words">
                            &ldquo;{ep.epitaph}&rdquo;
                          </p>
                          {ep.notableHonorLabels.length > 0 && (
                            <div className="flex flex-wrap gap-1 min-w-0">
                              {ep.notableHonorLabels.map((hl) => (
                                <span
                                  key={`${ep.colonistId}-${hl}`}
                                  className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-900/80 text-slate-200 border border-slate-700/70"
                                >
                                  {hl}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div
                      data-testid="wave53-memorial-hall-empty"
                      className="rounded-lg bg-[#141F2E] border border-slate-700/70 px-3 py-2.5 text-xs text-[#B3C4D0] break-words"
                    >
                      No fallen frontier heroes inscribed in the Memorial Hall yet.
                    </div>
                  )}
                </div>

                {/* PART C: SEASONAL GRAND FESTIVALS & MILESTONE CEREMONIES */}
                <div
                  data-testid="wave53-town-festivals-section"
                  className="rounded-xl bg-[#0F1724] border border-emerald-500/35 p-3 space-y-3 min-w-0"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-200">
                        <Sparkles className="w-3.5 h-3.5 shrink-0" />
                        <span>Seasonal Grand Festival &amp; Milestone Ceremonies</span>
                      </div>
                      <p className="text-[11px] text-[#A9BAC7] break-words mt-0.5">
                        Host authentic town celebrations using Meals, Wood, and Silver to raise
                        colony morale, unity, and neighbor goodwill.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold shrink-0">
                      <span className="px-2 py-0.5 rounded-full bg-slate-900/85 text-emerald-200 border border-emerald-400/40">
                        Meals: {townMemoirsVm.supplies.meal}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-900/85 text-amber-200 border border-amber-400/40">
                        Wood: {townMemoirsVm.supplies.wood}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-900/85 text-sky-200 border border-sky-400/40">
                        Silver: {townMemoirsVm.supplies.silver}
                      </span>
                    </div>
                  </div>

                  {/* Active Festival Spectacle Banner */}
                  {townMemoirsVm.activeFestival && (
                    <div
                      data-testid="wave53-active-festival-banner"
                      className="rounded-xl bg-gradient-to-r from-amber-950/90 via-emerald-950/85 to-indigo-950/85 border border-amber-400/65 p-3 space-y-1.5 min-w-0"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-200">
                          <Flame className="w-4 h-4 text-amber-300 shrink-0" />
                          <span>Festival Underway Today</span>
                        </div>
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-900/85 text-emerald-100 border border-emerald-400/60 self-start sm:self-center shrink-0">
                          +{townMemoirsVm.activeFestival.moraleBoost} Mood · +
                          {townMemoirsVm.activeFestival.unityBoost} Unity
                        </span>
                      </div>
                      <div className="text-sm font-extrabold text-[#F1EDE2] break-words">
                        {townMemoirsVm.activeFestival.spectacleBanner}
                      </div>
                      <p className="text-[11px] text-amber-100/95 break-words">
                        {townMemoirsVm.activeFestival.attendeeCount} Attendees (
                        {townMemoirsVm.activeFestival.attendanceRate}% turnout)
                        {townMemoirsVm.activeFestival.featuredColonistNames.length > 0
                          ? ` · Led by ${townMemoirsVm.activeFestival.featuredColonistNames.join(', ')}`
                          : ''}
                        {townMemoirsVm.activeFestival.invitedNeighborName
                          ? ` · Guests: ${townMemoirsVm.activeFestival.invitedNeighborName} (+${townMemoirsVm.activeFestival.neighborGoodwillDelta} Goodwill)`
                          : ''}
                      </p>
                    </div>
                  )}

                  {/* Current Season Grand Festival Card */}
                  <div
                    data-testid={`wave53-festival-card-${townMemoirsVm.currentSeasonFestival.id}`}
                    className="rounded-xl bg-[#141F2E] border border-amber-400/45 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 min-w-0"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-extrabold text-[#F1EDE2] break-words">
                          {townMemoirsVm.currentSeasonFestival.name}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-950/85 text-amber-200 border border-amber-400/50">
                          {townMemoirsVm.seasonLabel} Grand Festival
                        </span>
                      </div>
                      <p className="text-[11px] text-[#B3C4D0] break-words">
                        {townMemoirsVm.currentSeasonFestival.description}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                        <span className="text-amber-200">
                          Cost: {townMemoirsVm.currentSeasonFestival.costLabel}
                        </span>
                        <span className="text-emerald-200">
                          {townMemoirsVm.currentSeasonFestival.moraleBoostLabel} ·{' '}
                          {townMemoirsVm.currentSeasonFestival.unityBoostLabel}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      data-testid={`wave53-host-festival-${townMemoirsVm.currentSeasonFestival.id}`}
                      disabled={!townMemoirsVm.currentSeasonFestival.canHost}
                      title={
                        townMemoirsVm.currentSeasonFestival.disabledReason ??
                        `Host ${townMemoirsVm.currentSeasonFestival.name} (${townMemoirsVm.currentSeasonFestival.costLabel})`
                      }
                      onClick={() =>
                        handleHostTownFestival(townMemoirsVm.currentSeasonFestival.id)
                      }
                      className="min-h-[44px] w-full sm:w-auto sm:min-w-[180px] shrink-0 px-3.5 py-2 rounded-xl bg-emerald-900/85 hover:bg-emerald-800/90 border border-emerald-400/60 text-xs font-extrabold text-[#F1EDE2] flex flex-col items-center justify-center gap-0.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                    >
                      <span>Host {townMemoirsVm.currentSeasonFestival.shortLabel}</span>
                      <span className="text-[10px] font-semibold break-words">
                        {townMemoirsVm.currentSeasonFestival.disabledReason ??
                          townMemoirsVm.currentSeasonFestival.costLabel}
                      </span>
                    </button>
                  </div>

                  {/* 3 Milestone Ceremonies Grid */}
                  <div
                    data-testid="wave53-milestone-ceremonies-grid"
                    className="grid grid-cols-1 sm:grid-cols-3 gap-2 min-w-0"
                  >
                    {townMemoirsVm.milestoneCeremonies.map((cer) => (
                      <div
                        key={cer.id}
                        data-testid={`wave53-festival-card-${cer.id}`}
                        className="rounded-xl bg-[#141F2E] border border-slate-700/75 p-2.5 flex flex-col justify-between gap-2 min-w-0"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                            <span className="text-xs font-extrabold text-[#F1EDE2] break-words">
                              {cer.name}
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-950/85 text-indigo-200 border border-indigo-400/45 self-start sm:self-center shrink-0">
                              {cer.moraleBoostLabel}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#9FB4C2] break-words">
                            {cer.description}
                          </p>
                          <div className="text-[11px] text-amber-200 font-semibold break-words">
                            Cost: {cer.costLabel}
                          </div>
                        </div>

                        <button
                          type="button"
                          data-testid={`wave53-host-festival-${cer.id}`}
                          disabled={!cer.canHost}
                          title={cer.disabledReason ?? `Host ${cer.name} (${cer.costLabel})`}
                          onClick={() => handleHostTownFestival(cer.id)}
                          className="min-h-[44px] w-full px-2.5 py-2 rounded-xl bg-indigo-900/80 hover:bg-indigo-800/90 border border-indigo-400/55 text-xs font-extrabold text-[#F1EDE2] flex flex-col items-center justify-center gap-0.5 transition disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
                        >
                          <span>Host {cer.shortLabel}</span>
                          <span className="text-[10px] font-semibold break-words">
                            {cer.disabledReason ?? '1-Tap Ceremony'}
                          </span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default CharacterProfileModal;
