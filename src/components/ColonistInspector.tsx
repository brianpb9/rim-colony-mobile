import { professionOf, limitationOf } from '../game/crew';
import { recovering, rescueLabel, urgentPatient } from '../game/ai/rescue';
import { summarizeColonistExplainability } from './WorkshopReport';
export { summarizeColonistExplainability } from './WorkshopReport';
import { focusProject } from '../game/ai/projects';
import { isProjectJob, watchActivity } from './WatchBar';
import { projectLabel } from '../game/ai/planTypes';
import { buildCoalescedTimelineMemories } from '../game/story/profileTimeline';
import { readyToHarvest } from '../game/harvest';
import React, { useEffect, useMemo, useState } from 'react';
import { wildlifeIdentity } from '../game/character/wildlife';
import {
  explainMoodDrops,
  type MoodDropCause,
} from '../game/platform/uxAndContent18';
import {
  AlertTriangle,
  Award,
  Brain,
  ChevronDown,
  ChevronUp,
  Compass,
  Crosshair,
  Crown,
  Flame,
  Heart,
  HeartPulse,
  KeyRound,
  MapPin,
  Pin,
  Shield,
  Sparkles,
  Star,
  Swords,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  HELMETS,
  HELMET_QUALITY_ARMOR_BONUS,
  ROLE_LABELS,
  TECH_TREE,
  TRAIT_POOL,
  WEAPONS,
} from '../game/constants';
import { coatType } from '../game/character/wardrobe';
import { getPawnJourney, isAtCamp, hasArrived } from '../game/character/journey';
import {
  EXPRESSION_LABELS,
  resolveExpression,
} from '../game/character/expressions';
import {
  commandRescuePawn,
  computePawnCombatArmor,
  getPrisonerRecruitCost,
  openVisitorProfile,
  ransomPrisoner,
  recruitDownedRaider,
  toggleDraft,
  togglePawnPinned,
  canApplyAidNow,
  useFieldMedkit,
} from '../game/engine';
import {
  getMemoryRing,
  getPawnFocusWorkFactor,
  getStressLevel,
  peekPawnPsychology,
} from '../game/social/social';
import {
  BOND_ARCHETYPE_LABELS,
  PERSONALITY_AXES,
  axisAdjective,
  evaluateBondArchetype,
  getCombatBondModifiers,
  getPersonalityVectors,
  getWorkBondModifiers,
  type BondArchetype,
  type PersonalityAxis,
} from '../game/social/bonds';
import {
  getActorHooks,
  getHooksAgainst,
  type ActorSecret,
  type SecretHook,
} from '../game/social/societyLegacy16';
import {
  RIM_QUALITY_LABELS,
  legacyToRimQuality,
  listTrackedItems,
  type HeirloomTier,
  type RimQualityTier,
  type TrackedItem,
} from '../game/production/itemLineage';
import type {
  BodyPartSlot,
  GameState,
  HelmetKind,
  HelmetQuality,
  Pawn,
  ResourceType,
} from '../game/types';
import { CharacterPortraitSVG } from './CharacterPortraitSVG';
import type { ProfileTab } from './CharacterProfileModal';
import { BODY_PART_NAMES } from './HealthBodyMapSVG';

export interface ColonistInspectorProps {
  state: GameState;
  pawn: Pawn;
  isLandscape?: boolean;
  onClose: () => void;
  onLocate: (x: number, y: number) => void;
  onOpenWorld?: () => void;
  onOpenFullProfile: (pawnId: string, tab?: ProfileTab) => void;
  onMutate: () => void;
  onFollow?: (id: string) => void;
  onPlans?: () => void;
  onTakeOver?: (id:string,version:number) => void;
}

interface UrgentConcern {
  label: string;
  severity: 'danger' | 'warn';
}

function getMostUrgentConcern(state: GameState, pawn: Pawn): UrgentConcern | null {
  if (pawn.dead) {
    return { label: wildlifeIdentity(pawn) ? 'Dead' : 'Fallen Colonist', severity: 'danger' };
  }

  if (pawn.mentalBreakUntil > state.gameTime) {
    const breakName = (pawn.mentalBreakType ?? 'stress').replace(/_/g, ' ');
    return {
      label: `Mental Break: ${breakName.charAt(0).toUpperCase() + breakName.slice(1)}`,
      severity: 'danger',
    };
  }

  // Check highest bleeding limb from live per-limb bodyParts
  if (pawn.bodyParts) {
    const slots = Object.keys(pawn.bodyParts) as BodyPartSlot[];
    let worstBleedSlot: BodyPartSlot | null = null;
    let worstBleed = 0.02;
    for (const slot of slots) {
      const part = pawn.bodyParts[slot];
      if (part && part.bleeding > worstBleed) {
        worstBleed = part.bleeding;
        worstBleedSlot = slot;
      }
    }
    if (worstBleedSlot) {
      const part = pawn.bodyParts[worstBleedSlot];
      return {
        label: `Bleeding: ${BODY_PART_NAMES[worstBleedSlot].full}${part.injuryLabel ? ` (${part.injuryLabel})` : ''}`,
        severity: 'danger',
      };
    }
  }

  if (pawn.bleeding > 0.05) {
    return { label: 'Active Bleeding — Needs Tending', severity: 'danger' };
  }

  if (pawn.downed) {
    return {
      label: pawn.faction === 'raider' ? 'Captured Prisoner (Downed)' : 'Downed — Needs Rescue',
      severity: pawn.faction === 'raider' ? 'warn' : 'danger',
    };
  }

  if (pawn.illness && pawn.illness.severity > 0.1) {
    const immPct = Math.round(pawn.illness.immunity * 100);
    return {
      label: `${pawn.illness.name} (${immPct}% Immunity)`,
      severity: pawn.illness.severity > 0.55 ? 'danger' : 'warn',
    };
  }

  if (pawn.faction === 'colony' && pawn.food < 20) {
    return { label: `Starving (${Math.round(pawn.food)}% Food)`, severity: 'danger' };
  }

  if (pawn.bodyParts) {
    const slots = Object.keys(pawn.bodyParts) as BodyPartSlot[];
    const severeSlot =
      slots.find((s) => pawn.bodyParts?.[s]?.status === 'critical') ??
      slots.find((s) => pawn.bodyParts?.[s]?.status === 'wounded');
    if (severeSlot) {
      const part = pawn.bodyParts[severeSlot];
      return {
        label: `${part.status === 'critical' ? 'Critical' : 'Wounded'}: ${BODY_PART_NAMES[severeSlot].full}`,
        severity: part.status === 'critical' ? 'danger' : 'warn',
      };
    }
  }

  if (pawn.faction === 'colony' && pawn.rest < 15) {
    return { label: `Exhausted (${Math.round(pawn.rest)}% Rest)`, severity: 'warn' };
  }

  if (pawn.faction === 'colony' && pawn.mood < 28) {
    return { label: `Mental Break Risk (${Math.round(pawn.mood)}% Mood)`, severity: 'warn' };
  }

  return null;
}

function workContext(state: GameState, pawn: Pawn) {
  const project = state.autonomy?.projects.find(p=>isProjectJob(pawn,p)) ?? focusProject(state);
  const assigned = project && (isProjectJob(pawn, project) || project.ownerId === pawn.id ||
    project.crew?.includes(pawn.id)) ? project : undefined;
  const projectBlocked = assigned?.blocked || (assigned?.status === 'paused' ? 'Project on hold' : undefined);
  const explain = summarizeColonistExplainability(state, pawn, projectBlocked);
  const interrupted = explain.isInterrupted;
  const why = explain.currentReason;
  const title = assigned && projectLabel(assigned, true);
  let next = 'Recheck needs and priorities';
  if (interrupted) next = pawn.drafted ? 'Tap an enemy or a destination' : 'Recover';
  else if (pawn.path.length && pawn.job.type === 'sleep') next = 'Rest on arrival';
  else if (pawn.job.type==='warm_up') next = 'Warm up before going outside';
  else if (pawn.job.type==='eat') next = pawn.path.length?'Eat on arrival':'Finish this meal';
  else if (assigned?.blocked) next = 'Wait until work is safe';
  else if (assigned?.status === 'gathering') next = assigned.goal === 'wood' ?
    'Restock the wood supply' : `Plan the ${title?.toLowerCase()} when timber arrives`;
  else if (assigned?.status === 'building') next = `${title} · ${assigned.completed}/${assigned.total} built`;
  else if (assigned?.status === 'proposed') next = `${title} · Awaiting approval`;
  else if (assigned?.status === 'operational') next = assigned.goal === 'dorm' ? 'Rest when tired' :
    assigned.goal==='table' ? 'Eat when hungry' : assigned.goal==='desk'?'Research when scheduled':'Recheck needs and priorities';
  else if (pawn.path.length) next = 'Reach the destination';
  const blocked = explain.blocker ?? (interrupted ? 'Routine work on hold' : undefined);
  const trust = state.autonomy?.projects.reduce((total, p) =>
    p.proposerId === pawn.id ? total + (p.trust ?? 0) : total, 0);
  return { why, next, blocked, trust, assigned, explain };
}

export interface InspectorMoodCauseItem {
  id: string;
  category: MoodDropCause['category'];
  label: string;
  delta: number;
  impactText: string;
  sourceSummary: string;
  recoveryAction: string;
  focusX?: number;
  focusY?: number;
}

export interface InspectorBondItem {
  id: string;
  otherId?: string;
  name: string;
  relationLabel: string;
  opinion?: number;
  cueText?: string;
  tone: 'positive' | 'negative' | 'neutral';
}

export interface InspectorScarItem {
  id: string;
  label: string;
  detail?: string;
}

export interface InspectorMoodAndWhySummary {
  mood: {
    currentMood: number;
    targetMood: number;
    moodTrend: number;
    hasNegativeFactors: boolean;
    totalNegativeDelta: number;
    causeCount: number;
    primaryCause: InspectorMoodCauseItem | null;
    causes: InspectorMoodCauseItem[];
    headline: string;
    allCausesMapped: boolean;
  };
  aiWhy: {
    currentTask: string;
    reason: string;
    nextStep: string;
    blocker: string | null;
    backupWorker: string | null;
    previousDecision: string | null;
    alternatives: string[];
    isInterrupted: boolean;
  };
  bonds: InspectorBondItem[];
  scars: InspectorScarItem[];
  hasBondsOrScars: boolean;
}

interface OptionalLegacyShape {
  societyLegacy16?: {
    behavioralCues?: Array<{
      actorId: string;
      targetId: string;
      visibleActionText: string;
      day: number;
    }>;
    lifeMarks?: Record<
      string,
      {
        portraitMarks?: Array<{
          id: string;
          kind: string;
          label: string;
          location?: string;
          acquiredDay?: number;
          originStory?: string;
        }>;
      }
    >;
  };
}

function relationDisplayLabel(status: string): string {
  switch (status) {
    case 'spouse':
      return 'Spouse';
    case 'lover':
      return 'Lover';
    case 'friend':
      return 'Friend';
    case 'rival':
      return 'Rival';
    case 'ex':
      return 'Former Partner';
    case 'acquaintance':
      return 'Acquaintance';
    default:
      return 'Bond';
  }
}

function bondRank(item: InspectorBondItem): number {
  if (item.relationLabel === 'Spouse' || item.relationLabel === 'Lover') return 100;
  if (item.relationLabel === 'Bonded Pet' || item.relationLabel === 'Owes Life') return 95;
  if (item.relationLabel === 'Rival') return 88;
  if (item.relationLabel === 'Friend') return 80;
  if (item.relationLabel === 'Family' || item.relationLabel === 'Mentor') return 72;
  return 50 + Math.min(20, Math.abs(item.opinion ?? 0) / 5);
}

function collectObservableBonds(state: GameState, pawn: Pawn): InspectorBondItem[] {
  const items: InspectorBondItem[] = [];
  const seenKeys = new Set<string>();
  const cues = (state as GameState & OptionalLegacyShape).societyLegacy16?.behavioralCues ?? [];

  const findCueText = (otherId: string): string | undefined => {
    const match = [...cues]
      .reverse()
      .find(
        (c) =>
          (c.actorId === pawn.id && c.targetId === otherId) ||
          (c.actorId === otherId && c.targetId === pawn.id)
      );
    return match?.visibleActionText?.trim() || undefined;
  };

  const resolveName = (id: string): string | null => {
    const p = state.pawns.find((c) => c.id === id);
    if (p) return p.dead ? `${p.name} (Fallen)` : p.name;
    const m = state.memorials?.find((entry) => entry.id === id);
    if (m) return `${m.name} (Memorial)`;
    return null;
  };

  const relMap = state.relationships?.[pawn.id];
  if (relMap) {
    for (const [otherId, edge] of Object.entries(relMap)) {
      if (!edge) continue;
      const notableStatus = edge.status === 'spouse' || edge.status === 'lover' || edge.status === 'friend' || edge.status === 'rival' || edge.status === 'ex';
      if (!notableStatus && Math.abs(edge.opinion) < 20) continue;
      const name = resolveName(otherId);
      if (!name) continue;
      const tone: InspectorBondItem['tone'] =
        edge.status === 'rival' || edge.opinion <= -20
          ? 'negative'
          : edge.opinion >= 15 || edge.status === 'spouse' || edge.status === 'lover' || edge.status === 'friend'
            ? 'positive'
            : 'neutral';
      items.push({
        id: `rel:${otherId}`,
        otherId,
        name,
        relationLabel: relationDisplayLabel(edge.status),
        opinion: Math.round(edge.opinion),
        cueText: findCueText(otherId),
        tone,
      });
      seenKeys.add(otherId);
    }
  }

  if (pawn.bondedPetId && !seenKeys.has(pawn.bondedPetId)) {
    const petName = resolveName(pawn.bondedPetId);
    if (petName) {
      items.push({
        id: `pet:${pawn.bondedPetId}`,
        otherId: pawn.bondedPetId,
        name: petName,
        relationLabel: 'Bonded Pet',
        cueText: findCueText(pawn.bondedPetId),
        tone: 'positive',
      });
      seenKeys.add(pawn.bondedPetId);
    }
  }

  if (pawn.owedLifeTo && !seenKeys.has(pawn.owedLifeTo)) {
    const rescuerName = resolveName(pawn.owedLifeTo);
    if (rescuerName) {
      items.push({
        id: `owed:${pawn.owedLifeTo}`,
        otherId: pawn.owedLifeTo,
        name: rescuerName,
        relationLabel: 'Owes Life',
        cueText: findCueText(pawn.owedLifeTo) ?? 'Remembers life-saving rescue',
        tone: 'positive',
      });
      seenKeys.add(pawn.owedLifeTo);
    }
  }

  const mentorId = pawn.mentorId ?? pawn.origin?.mentorId;
  if (mentorId && !seenKeys.has(mentorId)) {
    const mentorName = resolveName(mentorId);
    if (mentorName) {
      items.push({
        id: `mentor:${mentorId}`,
        otherId: mentorId,
        name: mentorName,
        relationLabel: 'Mentor',
        cueText: findCueText(mentorId),
        tone: 'positive',
      });
      seenKeys.add(mentorId);
    }
  }

  for (const kinId of pawn.familyIds ?? []) {
    if (!kinId || seenKeys.has(kinId)) continue;
    const kinName = resolveName(kinId);
    if (!kinName) continue;
    items.push({
      id: `kin:${kinId}`,
      otherId: kinId,
      name: kinName,
      relationLabel: 'Family',
      cueText: findCueText(kinId),
      tone: 'positive',
    });
    seenKeys.add(kinId);
  }

  items.sort((a, b) => bondRank(b) - bondRank(a) || a.name.localeCompare(b.name));
  return items.slice(0, 6);
}

function collectPermanentScars(state: GameState, pawn: Pawn): InspectorScarItem[] {
  const items: InspectorScarItem[] = [];
  const seenLabels = new Set<string>();

  const pushScar = (id: string, label: string, detail?: string) => {
    const cleaned = label.trim();
    if (!cleaned) return;
    const key = cleaned.toLowerCase();
    if (seenLabels.has(key)) return;
    seenLabels.add(key);
    items.push({ id, label: cleaned, detail: detail?.trim() || undefined });
  };

  const lifeMarks = (state as GameState & OptionalLegacyShape).societyLegacy16?.lifeMarks?.[pawn.id]?.portraitMarks ?? [];
  for (const mark of lifeMarks) {
    const detailParts: string[] = [];
    if (mark.location) detailParts.push(mark.location.replace(/_/g, ' '));
    if (typeof mark.acquiredDay === 'number') detailParts.push(`Day ${mark.acquiredDay}`);
    if (mark.originStory) detailParts.push(mark.originStory);
    pushScar(`mark:${mark.id}`, mark.label, detailParts.join(' · '));
  }

  for (let i = 0; i < (pawn.scars ?? []).length; i++) {
    pushScar(`scar:${i}`, pawn.scars![i]);
  }

  if (pawn.bodyParts) {
    for (const slot of Object.keys(pawn.bodyParts) as BodyPartSlot[]) {
      const part = pawn.bodyParts[slot];
      if (!part?.scarred) continue;
      const partName = BODY_PART_NAMES[slot]?.full ?? slot.replace(/_/g, ' ');
      pushScar(
        `limb:${slot}`,
        part.injuryLabel ? `${part.injuryLabel} (${partName})` : `Scarred ${partName}`,
        'Permanent injury mark'
      );
    }
  }

  return items.slice(0, 6);
}

export function buildInspectorMoodAndWhySummary(state: GameState, pawn: Pawn): InspectorMoodAndWhySummary {
  const moodReport = explainMoodDrops(state, pawn);
  const causes: InspectorMoodCauseItem[] = moodReport.causes.map((c) => ({
    id: c.id,
    category: c.category,
    label: c.label,
    delta: c.delta,
    impactText: `${c.delta}`,
    sourceSummary: c.sourceSummary,
    recoveryAction: c.recoveryAction,
    focusX: c.actionTarget?.focusX,
    focusY: c.actionTarget?.focusY,
  }));

  const hasNegativeFactors = causes.length > 0;
  const headline = hasNegativeFactors
    ? `Why Mood Dropped (${moodReport.totalNegativeDelta} · ${causes.length} ${causes.length === 1 ? 'factor' : 'factors'})`
    : 'Mood steady · no negative factors';

  const isColonyCamp = pawn.faction === 'colony' && !pawn.dead && isAtCamp(pawn) && !getPawnJourney(state, pawn);
  const ctx = isColonyCamp ? workContext(state, pawn) : null;
  const fallbackExplain = ctx ? ctx.explain : summarizeColonistExplainability(state, pawn);

  const bonds = collectObservableBonds(state, pawn);
  const scars = collectPermanentScars(state, pawn);

  return {
    mood: {
      currentMood: moodReport.currentMood,
      targetMood: moodReport.targetMood,
      moodTrend: moodReport.moodTrend,
      hasNegativeFactors,
      totalNegativeDelta: moodReport.totalNegativeDelta,
      causeCount: causes.length,
      primaryCause: causes[0] ?? null,
      causes,
      headline,
      allCausesMapped: moodReport.allCausesMapped,
    },
    aiWhy: {
      currentTask: fallbackExplain.currentTaskLabel,
      reason: ctx ? ctx.why : fallbackExplain.currentReason,
      nextStep: ctx ? ctx.next : 'Continue current status',
      blocker: ctx ? (ctx.blocked ?? null) : fallbackExplain.blocker,
      backupWorker: fallbackExplain.backupLabel,
      previousDecision: fallbackExplain.previousDecision,
      alternatives: fallbackExplain.alternatives,
      isInterrupted: fallbackExplain.isInterrupted,
    },
    bonds,
    scars,
    hasBondsOrScars: bonds.length > 0 || scars.length > 0,
  };
}

export type StressTierBadge = 'Calm' | 'Tense' | 'Coping Break' | 'Crisis' | 'Mutation';

export interface SoulVectorChip {
  axis: PersonalityAxis;
  value: number; // -100..+100
  magnitude: number; // 0..100
  label: string; // e.g. 'Compassionate' or 'Callous'
  signedText: string; // e.g. '+68' or '-42'
  chipText: string; // e.g. 'Compassionate +68'
}

export interface SoulHeirloomChip {
  itemId: string;
  name: string;
  category: TrackedItem['category'];
  qualityTier: RimQualityTier;
  qualityLabel: string;
  heirloomTier: HeirloomTier;
  makersMark: string | null;
  makerName: string;
  craftedDay: number;
  killCount: number;
  renownScore: number;
  conditionPct: number;
  inspired: boolean;
}

export interface SoulWildermythBondChip {
  otherId: string;
  otherName: string;
  archetype: Exclude<BondArchetype, 'none'>;
  archetypeLabel: string;
  level: number; // 1..5
  opinion: number;
  effectName: string;
  effectDetail: string;
  activeNow: boolean;
  isRival: boolean;
  chipText: string; // e.g. "Lovers · Bram (Lover's Vengeance)"
}

export interface ColonistSoulSummary {
  stress: number; // 0..400
  stressMax: 400;
  stressPct: number; // 0..100
  stressLevel: 0 | 1 | 2 | 3 | 4;
  stressTier: StressTierBadge;
  stressColor: string;
  focus: number; // 0..100
  focusColor: string;
  focusWorkSpeedMult: number;
  focusQualityShift: -1 | 0 | 1;
  copingTraits: string[];
  mutatedTraits: string[];
  topVectors: SoulVectorChip[];
  equippedHeirloom: SoulHeirloomChip | null;
  topBond: SoulWildermythBondChip | null;
  secretsKnownCount: number;
  hooksHeldCount: number;
  hooksAgainstCount: number;
  coreMemoryCount: number;
  shortTermMemoryCount: number;
}

function resolveStressTierBadge(stress: number): { tier: StressTierBadge; color: string } {
  if (stress >= 300) return { tier: 'Mutation', color: '#E56358' };
  if (stress >= 200) return { tier: 'Crisis', color: '#F08076' };
  if (stress >= 100) return { tier: 'Coping Break', color: '#F1A543' };
  if (stress >= 50) return { tier: 'Tense', color: '#E8AD55' };
  return { tier: 'Calm', color: '#71BD88' };
}

function formatSnakeLabel(raw: string): string {
  return raw
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function defaultArchetypePayoff(
  archetype: Exclude<BondArchetype, 'none'>,
  level: number,
  otherName: string
): { effectName: string; detail: string } {
  switch (archetype) {
    case 'lovers': {
      const acc = Math.round((0.04 + level * 0.022) * 100);
      const veng = Math.round((0.12 + level * 0.046) * 100);
      return {
        effectName: "Lover's Vengeance",
        detail: `+${acc}% accuracy beside ${otherName}; +${veng}% vengeance damage if endangered`,
      };
    }
    case 'sworn_rivals': {
      const crit = Math.round((0.14 + level * 0.068) * 100);
      const refusal = Math.round(Math.min(0.65, 0.16 + level * 0.09) * 100);
      return {
        effectName: 'Watch This!',
        detail: `+${crit}% crit burst outdoing ${otherName}, ${refusal}% assist refusal risk`,
      };
    }
    case 'blood_siblings': {
      const cov = Math.round((0.06 + level * 0.038) * 100);
      const rescue = Math.round((0.12 + level * 0.06) * 100);
      return {
        effectName: 'Got Your Back',
        detail: `+${cov}% cover & +${rescue}% rescue speed beside ${otherName}`,
      };
    }
    case 'mentor_protege': {
      const acc = Math.round((0.04 + level * 0.016) * 100);
      const steady = Math.round((0.08 + level * 0.04) * 100);
      return {
        effectName: 'Steady Instruction',
        detail: `+${acc}% accuracy & -${steady}% combat stress beside ${otherName}`,
      };
    }
    case 'friends':
    default: {
      const cov = Math.round((0.04 + level * 0.03) * 100);
      return {
        effectName: 'Got Your Back',
        detail: `+${cov}% cover fighting near friend ${otherName}`,
      };
    }
  }
}

function archetypeWeight(archetype: Exclude<BondArchetype, 'none'>): number {
  switch (archetype) {
    case 'lovers':
      return 500;
    case 'blood_siblings':
      return 420;
    case 'sworn_rivals':
      return 390;
    case 'mentor_protege':
      return 340;
    case 'friends':
      return 260;
  }
}

function hasFullSocietyLegacyStore(state: GameState): boolean {
  const raw = (state as GameState & { societyLegacy16?: { version?: unknown; secrets?: unknown } })
    .societyLegacy16;
  return Boolean(raw && raw.version === 1 && Array.isArray(raw.secrets));
}

function qualityTierAccent(tier: RimQualityTier): string {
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

/**
 * Pure view-model builder for ColonistInspector Character Soul summary.
 * Reads 100% real data from social.ts, bonds.ts, societyLegacy16.ts, and itemLineage.ts
 * with zero fake/placeholder data and zero mutation to state or pawn.
 */
export function buildColonistSoulSummary(state: GameState, pawn: Pawn): ColonistSoulSummary {
  const psych = peekPawnPsychology(pawn);
  const stress = Math.round(Math.max(0, Math.min(400, psych.stress)));
  const stressLevel = getStressLevel(stress);
  const stressInfo = resolveStressTierBadge(stress);
  const stressPct = Math.round((stress / 400) * 100);

  const focusInfo = getPawnFocusWorkFactor(pawn);
  const focus = Math.round(Math.max(0, Math.min(100, focusInfo.focus)));
  const focusColor = focus >= 65 ? '#65B5CE' : focus >= 35 ? '#E8AD55' : '#E56358';

  // CK3 8-Vector Personality -> top 3 defining vectors by magnitude
  const vectors = getPersonalityVectors(pawn);
  const topVectors: SoulVectorChip[] = PERSONALITY_AXES.map((axis) => {
    const value = vectors[axis];
    const label = axisAdjective(axis, value);
    const signedText = value >= 0 ? `+${value}` : `${value}`;
    return {
      axis,
      value,
      magnitude: Math.abs(value),
      label,
      signedText,
      chipText: `${label} ${signedText}`,
    };
  })
    .sort((a, b) => b.magnitude - a.magnitude || a.axis.localeCompare(b.axis))
    .slice(0, 3);

  // Equipped Living Heirloom weapon from itemLineage.ts
  const heldWeapons = listTrackedItems(state, { holderId: pawn.id, category: 'weapon' });
  heldWeapons.sort((a, b) => {
    const aMatch = a.baseKind === pawn.weapon ? 1 : 0;
    const bMatch = b.baseKind === pawn.weapon ? 1 : 0;
    if (bMatch !== aMatch) return bMatch - aMatch;
    return (
      b.renownScore - a.renownScore ||
      (b.killCount ?? 0) - (a.killCount ?? 0) ||
      a.id.localeCompare(b.id)
    );
  });
  const trackedWeapon = heldWeapons[0] ?? null;
  let equippedHeirloom: SoulHeirloomChip | null = null;
  if (trackedWeapon) {
    const qualityTier = trackedWeapon.qualityTier ?? legacyToRimQuality(trackedWeapon.quality);
    equippedHeirloom = {
      itemId: trackedWeapon.id,
      name: trackedWeapon.name,
      category: trackedWeapon.category,
      qualityTier,
      qualityLabel: RIM_QUALITY_LABELS[qualityTier],
      heirloomTier: trackedWeapon.heirloomTier,
      makersMark: trackedWeapon.makersMark ?? null,
      makerName: trackedWeapon.makerName,
      craftedDay: trackedWeapon.craftedDay,
      killCount: trackedWeapon.killCount ?? 0,
      renownScore: trackedWeapon.renownScore,
      conditionPct: Math.round(
        (trackedWeapon.condition / Math.max(1, trackedWeapon.maxCondition)) * 100
      ),
      inspired: Boolean(trackedWeapon.inspired),
    };
  }

  // Top Wildermyth Bond & real live Combat/Work Payoffs
  const combatMods = getCombatBondModifiers(state, pawn);
  const workMods = getWorkBondModifiers(state, pawn);
  const candidates: Array<{ chip: SoulWildermythBondChip; score: number }> = [];

  for (const other of state.pawns) {
    if (other.id === pawn.id || other.faction !== 'colony') continue;
    const summary = evaluateBondArchetype(state, pawn, other);
    if (summary.archetype === 'none' || summary.level <= 0) continue;

    const matchingCombatTriggers = combatMods.triggers.filter((t) => t.otherId === other.id);
    const vengeanceTrigger = matchingCombatTriggers.find(
      (t) => t.effectName === "Lover's Vengeance"
    );
    const liveCombatTrigger = vengeanceTrigger ?? matchingCombatTriggers[0];
    const liveWorkTrigger = workMods.triggers.find((t) => t.otherId === other.id);

    const activeTrigger = liveCombatTrigger ?? liveWorkTrigger ?? null;
    const fallback = defaultArchetypePayoff(summary.archetype, summary.level, other.name);
    const rawEffectName = activeTrigger ? activeTrigger.effectName : fallback.effectName;
    const shortEffectName = rawEffectName.replace(/\s*\(Rival Friction\)$/i, '');
    const effectDetail = activeTrigger ? activeTrigger.detail : fallback.detail;
    const archetypeLabel = BOND_ARCHETYPE_LABELS[summary.archetype];

    const score =
      (vengeanceTrigger ? 1000 : activeTrigger ? 300 : 0) +
      archetypeWeight(summary.archetype) +
      summary.level * 40 +
      Math.abs(summary.opinion) -
      (other.dead ? 250 : 0);

    candidates.push({
      score,
      chip: {
        otherId: other.id,
        otherName: other.name,
        archetype: summary.archetype,
        archetypeLabel,
        level: summary.level,
        opinion: Math.round(summary.opinion),
        effectName: shortEffectName,
        effectDetail,
        activeNow: Boolean(activeTrigger),
        isRival: summary.archetype === 'sworn_rivals',
        chipText: `${archetypeLabel} · ${other.name} (${shortEffectName})`,
      },
    });
  }
  candidates.sort((a, b) => b.score - a.score || a.chip.otherName.localeCompare(b.chip.otherName));
  const topBond = candidates[0]?.chip ?? null;

  // Secrets & Leverage Hooks from societyLegacy16 (read-only guard preserves partial states)
  let secretsKnownCount = 0;
  let hooksHeldCount = 0;
  let hooksAgainstCount = 0;
  if (hasFullSocietyLegacyStore(state)) {
    const store = (
      state as GameState & { societyLegacy16: { secrets: ActorSecret[] } }
    ).societyLegacy16;
    secretsKnownCount = store.secrets.filter(
      (s) => s.subjectId === pawn.id || s.holderIds.includes(pawn.id)
    ).length;
    const heldHooks: SecretHook[] = getActorHooks(state, pawn.id);
    const againstHooks: SecretHook[] = getHooksAgainst(state, pawn.id);
    hooksHeldCount = heldHooks.length;
    hooksAgainstCount = againstHooks.length;
  }

  const ring = getMemoryRing(pawn);

  return {
    stress,
    stressMax: 400,
    stressPct,
    stressLevel,
    stressTier: stressInfo.tier,
    stressColor: stressInfo.color,
    focus,
    focusColor,
    focusWorkSpeedMult: focusInfo.workSpeedMultiplier,
    focusQualityShift: focusInfo.qualityShift,
    copingTraits: psych.copingTraits.map(formatSnakeLabel),
    mutatedTraits: [...psych.mutatedTraits],
    topVectors,
    equippedHeirloom,
    topBond,
    secretsKnownCount,
    hooksHeldCount,
    hooksAgainstCount,
    coreMemoryCount: ring.core.length,
    shortTermMemoryCount: ring.shortTerm.length,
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

function resolveTechDisplayName(id: string): string {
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
      lockedReason = `Requires ${resolveTechDisplayName(def.requiresTech)}`;
    } else if (
      def.requiresAnyTech &&
      !def.requiresAnyTech.some((techId) => Boolean(unlockedMap[techId]))
    ) {
      unlocked = false;
      lockedReason = `Requires ${def.requiresAnyTech.map(resolveTechDisplayName).join(' or ')}`;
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

export const ColonistInspector: React.FC<ColonistInspectorProps> = ({
  state,
  pawn,
  isLandscape = false,
  onClose,
  onLocate,
  onOpenWorld,
  onOpenFullProfile,
  onMutate,
  onFollow,
  onPlans,
  onTakeOver,
}) => {
  const [moodDropExpanded, setMoodDropExpanded] = useState(false);
  const [bondsScarsExpanded, setBondsScarsExpanded] = useState(false);
  useEffect(() => {
    setMoodDropExpanded(false);
    setBondsScarsExpanded(false);
  }, [pawn.id]);

  const visit = state.deerShelter;
  const trail = visit && !pawn.dead && (visit.deerId === pawn.id || visit.petId === pawn.id) ? visit : null;
  const berries = trail?.stage === 'found' ? state.tiles[trail.targetY]?.[trail.targetX] : null;
  const isColony = pawn.faction === 'colony';
  const isRaiderPrisoner = pawn.faction === 'raider' && pawn.downed && !pawn.dead;
  const isVisitorOrTrader = (pawn.faction === 'visitor' || pawn.faction === 'trader') && !pawn.dead;
  const isHardPaused = state.speed === 0 && !canApplyAidNow(state, pawn);

  const hasHostiles = useMemo(
    () =>
      state.pawns.some(
        (p) => (p.faction === 'raider' || p.faction === 'animal') && !p.dead && !p.downed
      ),
    [state.pawns]
  );

  const isRally = Boolean(state.rallyUntil && state.rallyUntil > state.gameTime);
  const expression = resolveExpression(pawn, hasHostiles, isRally);
  const expressionLabel = expression === 'sad' && (pawn.mourning?.until ?? 0) > state.gameTime
    ? 'Grieving' : EXPRESSION_LABELS[expression];
  const journey = getPawnJourney(state, pawn);
  const isAway = !isAtCamp(pawn) || Boolean(journey);
  const concern = getMostUrgentConcern(state, pawn);
  const work = isColony && !pawn.dead && !isAway ? workContext(state, pawn) : null;
  const inspectorSummary = isColony && !pawn.dead ? buildInspectorMoodAndWhySummary(state, pawn) : null;
  const soulSummary = isColony && !pawn.dead ? buildColonistSoulSummary(state, pawn) : null;
  const armorVm =
    isColony || pawn.faction === 'raider' ? buildColonistArmorUiViewModel(state, pawn) : null;
  const memories = isColony ? buildCoalescedTimelineMemories(pawn.memories ?? []) : [];
  const moment = memories.find(item => item.summary && item.memory.kind !== 'chat') ??
    memories.find(item => item.summary);
  const personal = pawn.memories?.find(m=>m.eventId?.startsWith('life-') || m.eventId?.startsWith('river-'));
  const day = personal?.day ?? moment?.memory.day ?? pawn.lifeStats?.joinedDay;
  const targetId=work?.assigned?.id, targetVersion=work?.assigned?.version;

  const isCriticalDanger =
    isColony &&
    !pawn.dead &&
    !isAway &&
    (urgentPatient(pawn) || pawn.bleeding > 0.05);

  const criticalHelperInfo = isCriticalDanger ? rescueLabel(state, pawn) : null;

  const traitDef = useMemo(
    () => TRAIT_POOL.find((t) => t.name === pawn.trait),
    [pawn.trait]
  );

  const hpPct = Math.max(0, Math.min(100, (pawn.hp / Math.max(1, pawn.maxHp)) * 100));
  const hpColor = hpPct >= 65 ? '#71BD88' : hpPct >= 35 ? '#F1A543' : '#E56358';
  const moodPct = Math.max(0, Math.min(100, pawn.mood));
  const moodColor = moodPct >= 60 ? '#71BD88' : moodPct >= 32 ? '#F1A543' : '#E56358';

  const weaponDef = WEAPONS[pawn.weapon] ?? WEAPONS.fists;
  const needsMedical =
    isColony &&
    !pawn.dead &&
    (pawn.downed || pawn.bleeding > 0 || pawn.hp < pawn.maxHp || Boolean(pawn.illness));

  const medkitCooldownLeft =
    pawn.medicalRecoveryUntil && pawn.medicalRecoveryUntil > state.gameTime
      ? Math.ceil(pawn.medicalRecoveryUntil - state.gameTime)
      : 0;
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
  const medkitTooltip = !needsMedical
    ? `${pawn.name} has no active injuries or illness`
    : isHardPaused
      ? 'Simulation is paused — unpause to apply Field Medkit'
      : state.resources.medicine < 1
        ? 'No Medicine available in stockpile'
        : stabilized
          ? recoveryLabel
          : 'Use 1 Medicine to stop bleeding & restore +18 HP';

  const recruitCost = getPrisonerRecruitCost(state);
  const canAffordRecruit = state.resources.silver >= recruitCost;
  const wasFriendlyPrisoner =
    pawn.factionId === 'starfarer_guild' || pawn.factionId === 'outlander_union';
  const ransomPayout = wasFriendlyPrisoner ? 25 : 75;

  const isMayor = Boolean(pawn.isMayor || state.mayorId === pawn.id);

  // Active top role tag for compact context
  const primaryRoleLabel = useMemo(() => {
    if (!isColony) return null;
    const roles = Object.keys(ROLE_LABELS) as Array<keyof typeof ROLE_LABELS>;
    let bestRole: keyof typeof ROLE_LABELS | null = null;
    let bestPrio = 99;
    for (const r of roles) {
      if (!pawn.roles[r]) continue;
      const p = pawn.priorities?.[r] ?? 2;
      if (p > 0 && p < bestPrio) {
        bestPrio = p;
        bestRole = r;
      }
    }
    return bestRole ? ROLE_LABELS[bestRole].label : null;
  }, [isColony, pawn.priorities, pawn.roles]);

  const handleTogglePin = () => {
    if (togglePawnPinned(state, pawn.id)) {
      onMutate();
    }
  };

  const handleToggleDraft = () => {
    toggleDraft(state, pawn.id);
    onMutate();
  };

  const handleRescue = () => {
    if (criticalHelperInfo?.button && commandRescuePawn(state, pawn.id, criticalHelperInfo.button === 'Release one medic')) {
      onMutate();
    }
  };

  const handleMedkit = () => {
    if (medkitDisabled) return;
    if (useFieldMedkit(state, pawn.id)) {
      onMutate();
    }
  };

  const handleRecruit = () => {
    if (recruitDownedRaider(state, pawn.id)) {
      onMutate();
    }
  };

  const handleRansom = () => {
    if (ransomPrisoner(state, pawn.id)) {
      onMutate();
      onClose();
    }
  };

  const handleOpenVisitor = () => {
    if (openVisitorProfile(state, pawn.id)) {
      onMutate();
    }
  };

  const portrait = (
    <CharacterPortraitSVG
      pawn={pawn}
      size={isLandscape ? 44 : 56}
      hasHostiles={hasHostiles}
      isRally={isRally}
      memorial={pawn.dead}
    />
  );

  return (
    <div
      className={`rp-inspector flex flex-col overflow-hidden ${
        isLandscape
          ? 'w-[272px] max-h-[calc(100dvh-118px)]'
          : 'w-full max-w-[420px] max-h-[min(60dvh,calc(100dvh-220px))]'
      } rim-panel rounded-2xl text-[#F1EDE2] pointer-events-auto`}
      role="region"
      aria-label={`Quick inspector for ${pawn.name}`}
    >
      <div
        data-testid="inspector-scroll-body"
        className={`flex-1 min-h-0 overflow-y-auto overscroll-contain no-scrollbar ${
          isLandscape ? 'p-2 pb-1.5' : 'p-3 pb-2'
        }`}
      >
      {/* Top Row: Portrait, Identity, Pin & Close */}
      <div className="flex items-start gap-2">
        {isColony ? (
          <button
            type="button"
            onClick={() => onOpenFullProfile(pawn.id)}
            className="shrink-0 min-h-[44px] min-w-[44px] rounded-xl overflow-hidden cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#E8AD55]"
            aria-label={`Open ${pawn.name}’s full profile`}
          >
            {portrait}
          </button>
        ) : (
          <div className="shrink-0 rounded-xl overflow-hidden">{portrait}</div>
        )}

        <div className="min-w-0 flex-1 pt-0.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <h3 className={`rim-display ${isLandscape ? 'text-sm' : 'text-base'} font-bold text-[#F1EDE2] leading-tight truncate`}>
              {pawn.name}
            </h3>
            {isMayor && (
              <span
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#E8AD55]/20 border border-[#E8AD55]/50 text-[#E8AD55] text-[10px] font-bold leading-none"
                title="Elected Colony Mayor"
              >
                <Crown className="w-3 h-3" />
                Mayor
              </span>
            )}
            {pawn.age !== undefined && (
              <span className="text-[10px] text-[#AEC0C1] rf-nums font-medium">
                Age {pawn.age}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 mt-0.5 min-w-0 flex-wrap">
            <span className="text-[13px] text-[#BEC9CD]">
              {wildlifeIdentity(pawn) || pawn.backstory ||
                (pawn.faction === 'raider'
                  ? 'Hostile Raider'
                  : pawn.faction === 'trader'
                    ? 'Caravan Merchant'
                    : pawn.faction === 'visitor'
                      ? 'Frontier Traveler'
                      : pawn.faction === 'pet'
                        ? 'Colony Companion'
                        : 'Frontier Settler')}
            </span>
            {isLandscape && pawn.trait && (
              <span
                title={pawn.traitDesc}
                className={`shrink-0 text-[10px] px-1.5 py-0.5 rounded font-semibold leading-none border ${
                  traitDef?.flaw
                    ? 'bg-[#F1A543]/15 text-[#F1A543] border-[#F1A543]/40'
                    : 'bg-[#26363B] text-[#E8AD55] border-[#E8AD55]/35'
                }`}
              >
                {pawn.trait}
              </span>
            )}
          </div>

          {!isLandscape && (
            <div className="flex items-center gap-1.5 flex-wrap mt-1">
              {pawn.trait && (
                <span
                  title={pawn.traitDesc}
                  className={`text-[11px] px-1.5 py-0.5 rounded font-semibold leading-none border ${
                    traitDef?.flaw
                      ? 'bg-[#F1A543]/15 text-[#F1A543] border-[#F1A543]/40'
                      : 'bg-[#26363B] text-[#E8AD55] border-[#E8AD55]/35'
                  }`}
                >
                  {pawn.trait}
                </span>
              )}
              {primaryRoleLabel && (
                <span className="text-[11px] px-1.5 py-0.5 rounded bg-[#26363B] text-[#AEC0C1] border border-white/10 font-medium leading-none">
                  {primaryRoleLabel}
                </span>
              )}
              {pawn.drafted && pawn.inCover && (
                <span
                  className="text-[11px] px-1.5 py-0.5 rounded bg-[#65B5CE]/20 text-[#65B5CE] border border-[#65B5CE]/45 font-semibold leading-none"
                  title="In Ballistic Cover"
                >
                  In Cover
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0 -mr-1 -mt-1">
          {isColony && !pawn.dead && (
            <button
              type="button"
              onClick={handleTogglePin}
              aria-label={pawn.pinned ? 'Unpin colonist' : 'Pin colonist'}
              aria-pressed={Boolean(pawn.pinned)}
              title={pawn.pinned ? 'Unpin from HUD strip' : 'Pin colonist'}
              className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center transition border ${
                pawn.pinned
                  ? 'bg-[#E8AD55]/20 border-[#E8AD55]/60 text-[#E8AD55]'
                  : 'bg-transparent border-transparent text-[#AEC0C1] hover:bg-white/10 hover:text-[#F1EDE2]'
              }`}
            >
              <Pin className={`w-4 h-4 ${pawn.pinned ? 'fill-[#E8AD55]' : ''}`} />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close inspector"
            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-[#AEC0C1] hover:bg-white/10 hover:text-[#F1EDE2] transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Live Expression & Current Activity */}
      <div className="mt-1.5 px-2.5 py-1.5 rounded-xl bg-[#11191C]/80 border border-white/10 flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-[#65B5CE] shrink-0">
          {expressionLabel}
        </span>
        <span className="text-sm text-[#FFF9F0] font-semibold text-right">
          {work && <span className="text-[#AEC0C1]">Now · </span>}
          {isAway
            ? journey?.isScout
              ? 'Scouting Trail'
              : 'On Expedition'
            : pawn.faction === 'wildlife' && pawn.job.label === 'Grazing' && pawn.path.length
              ? 'Roaming'
              : watchActivity(pawn)}
        </span>
      </div>

      {trail?.stage === 'waiting' && (
        <p className="mt-2 text-xs text-[#E8AD55]">The deer is sheltering. Watch where it goes when the rain stops.</p>
      )}
      {trail?.stage === 'trail' && (
        <p className="mt-2 text-xs text-[#E8AD55]">The deer is moving again. Follow its tracks.</p>
      )}
      {berries?.natural === 'berry_bush' && readyToHarvest(berries) && !berries.fire && !berries.blueprint && !berries.structure && (
        <button type="button" onClick={() => onLocate(berries.x + .5, berries.y + .5)}
          className="w-full mt-2 rounded-xl min-h-[44px] text-xs font-semibold rim-btn-steel">
          Show the berries the deer found
        </button>
      )}

      {/* Away Expedition / Scouting Destination & ETA Pill (shown cleanly once) */}
      {isAway && (
        <div
          data-testid="inspector-away-status"
          className="mt-1.5 px-2.5 py-1.5 rounded-xl bg-[#65B5CE]/15 border border-[#65B5CE]/45 flex items-center justify-between gap-2 text-[11px]"
          role="status"
        >
          <span className="flex items-center gap-1.5 font-semibold text-[#98DBEC] min-w-0">
            <Compass className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{journey?.summary ?? 'Away from camp'}</span>
          </span>
          <span className="shrink-0 font-bold text-[#65B5CE]">Off-Map</span>
        </div>
      )}

      {/* Single Most Urgent Concern Pill */}
      {concern && (
        <div
          className={`mt-1.5 px-2.5 py-1.5 rounded-xl border flex items-center gap-1.5 text-[11px] font-semibold ${
            concern.severity === 'danger'
              ? 'bg-[#B9382F]/25 border-[#E56358]/60 text-[#F08076]'
              : 'bg-[#F1A543]/15 border-[#F1A543]/50 text-[#F1A543]'
          }`}
          role="status"
        >
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{concern.label}</span>
        </div>
      )}

      {/* Critical Danger: Highlight Who Can Help */}
      {criticalHelperInfo && (
        <div
          data-testid="inspector-helper-highlight"
          className="mt-1.5 px-2.5 py-1.5 rounded-xl bg-[#162624]/90 border border-[#71BD88]/50 flex items-center justify-between gap-2 text-[11px]"
          role="status"
        >
          <span className="flex items-center gap-1.5 min-w-0 text-[#F1EDE2] font-semibold">
            <HeartPulse className="w-3.5 h-3.5 text-[#71BD88] shrink-0" />
            <span>
              {criticalHelperInfo.text}
            </span>
          </span>
          {criticalHelperInfo.helper && (
            <button
              type="button"
              onClick={() => onLocate(criticalHelperInfo.helper!.x, criticalHelperInfo.helper!.y)}
              className="min-h-[44px] px-2.5 rounded-lg bg-[#71BD88]/20 border border-[#71BD88]/60 text-[#71BD88] font-bold shrink-0 transition hover:bg-[#71BD88]/30"
            >
              {criticalHelperInfo.button ? 'Locate' : 'Follow'}
            </button>
          )}
        </div>
      )}

      {work && (
        <section className="mt-2 text-sm leading-snug" data-testid="inspector-work-context">
          <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 px-1">
            <dt className="text-[#AEC0C1]">Task</dt>
            <dd data-testid="inspector-current-task" className="font-medium text-[#FFF9F0]">
              {work.explain.currentTaskLabel}
            </dd>
            <dt className="text-[#AEC0C1]">Why?</dt><dd className="first-letter:uppercase">{work.why}</dd>
            <dt className="text-[#AEC0C1]">Next</dt><dd>{work.next}</dd>
            {work.blocked && <>
              <dt className="text-[#BEC9CD]">Blocked by</dt>
              <dd data-testid="inspector-blocker" className="text-[#FFCB75]">{work.blocked}</dd>
            </>}
            {work.explain.backupLabel && <>
              <dt className="text-[#AEC0C1]">Backup</dt>
              <dd data-testid="inspector-backup-worker" className="text-[#D4E4E7]">{work.explain.backupLabel}</dd>
            </>}
            <dt className="text-[#AEC0C1]">Review</dt>
            <dd data-testid="inspector-next-review" className="rf-nums text-[#AEC0C1]">
              {work.explain.nextReviewLabel}
              {work.explain.avoidableIdleNote ? ` · ${work.explain.avoidableIdleNote}` : ''}
            </dd>
            {work.explain.previousDecision && <>
              <dt className="text-[#8FA3A8]">Previous</dt>
              <dd data-testid="inspector-previous-decision" className="text-[#8FA3A8] text-xs">
                {work.explain.previousDecision}
              </dd>
            </>}
            {!!work.trust && <>
              <dt className="text-[#AEC0C1]">Trust</dt>
              <dd className="text-[#71BD88]">+{work.trust} from colony plans</dd>
            </>}
            {pawn.origin && <>
              <dt className="text-[#AEC0C1]">{professionOf(pawn).name}</dt><dd>{pawn.origin.ambition} · Social {pawn.origin.socialSkill}</dd>
              <dt className="text-[#AEC0C1]">Motive</dt><dd>{pawn.origin.reason}</dd>
              <dt className="text-[#AEC0C1]">{limitationOf(pawn).name}</dt><dd>{limitationOf(pawn).hint}</dd>
              {pawn.origin.mentorId && <><dt className="text-[#AEC0C1]">Mentor</dt><dd>{state.pawns.find(c=>c.id===pawn.origin?.mentorId)?.name ?? state.memorials?.find(m=>m.id===pawn.origin?.mentorId)?.name ?? 'Away'}</dd></>}
            </>}
          </dl>
          {day != null && <button type="button" className="rp-moment min-h-[44px]" onClick={() => onOpenFullProfile(pawn.id, 'story')}>
            <span>Life Story · {!personal && moment?.daySpan || `Day ${day}`}</span>
            {personal?.summary ?? moment?.summary ?? (hasArrived(state,pawn) ? 'Arrived at ' + state.colonyName + '.' : 'On the way to camp.')}
          </button>}
          <div className="rp-quick-actions flex flex-wrap gap-1 mt-2 font-bold">
            {onFollow && <button type="button" className="flex-1 min-h-[44px] rounded-xl rim-btn-steel"
              onClick={() => onFollow(pawn.id)}>Follow</button>}
            <button type="button" className="flex-1 min-h-[44px] rounded-xl rim-btn-steel"
              onClick={() => onOpenFullProfile(pawn.id, 'skills')}>Prioritize</button>
            {onTakeOver && work.assigned && ['building', 'gathering', 'proposed', 'blocked'].includes(work.assigned.status)
              ? <button type="button" className="flex-1 min-h-[44px] rounded-xl rim-btn-steel"
                onClick={()=>targetId && targetVersion!=null && onTakeOver(targetId,targetVersion)}>Take Over</button>
              : onPlans && <button type="button" className="flex-1 min-h-[44px] rounded-xl rim-btn-steel"
                onClick={() => onPlans()}>Plans</button>}
          </div>
        </section>
      )}

      {/* Compact HP & Mood Bars */}
      <div className={`mt-1.5 grid ${isColony ? 'grid-cols-2' : 'grid-cols-1'} gap-1.5`}>
        <div className="bg-[#11191C]/65 rounded-xl px-2 py-1.5 border border-white/5">
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="flex items-center gap-1 text-[#AEC0C1] font-medium">
              <Heart className="w-3 h-3 text-[#E56358]" />
              HP
            </span>
            <span className="rf-nums font-bold text-[#F1EDE2]">
              {Math.ceil(pawn.hp)}/{pawn.maxHp}
            </span>
          </div>
          <div className="w-full h-1.5 bg-[#26363B] rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-200"
              style={{ width: `${hpPct}%`, backgroundColor: hpColor }}
            />
          </div>
        </div>

        {isColony && (
          <div className="bg-[#11191C]/65 rounded-xl px-2 py-1.5 border border-white/5">
            <div className="flex items-center justify-between text-[11px] mb-1">
              <span className="flex items-center gap-1 text-[#AEC0C1] font-medium">
                <Sparkles className="w-3 h-3 text-[#E8AD55]" />
                Mood
              </span>
              <span className="rf-nums font-bold text-[#F1EDE2]">{Math.round(moodPct)}%</span>
            </div>
            <div className="w-full h-1.5 bg-[#26363B] rounded-full overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-200"
                style={{ width: `${moodPct}%`, backgroundColor: moodColor }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Character Soul Quick View: CK3 Stress 0..400, DF Focus, Top 3 Vectors, Wildermyth Bond & Heirloom */}
      {soulSummary && (
        <div data-testid="inspector-character-soul" className="mt-1.5 space-y-1.5">
          {/* Live CK3 Stress (0..400) & DF Focus (0..100) */}
          <button
            type="button"
            data-testid="inspector-soul-stress-focus"
            onClick={() => onOpenFullProfile(pawn.id, 'mind')}
            className="w-full min-h-[44px] text-left rounded-xl bg-[#11191C]/75 border border-white/10 hover:border-[#E8AD55]/45 px-2.5 py-2 transition"
            aria-label={`Inspect ${pawn.name}'s mind, stress, and memories`}
          >
            <div className="grid grid-cols-2 gap-2">
              <div className="min-w-0">
                <div className="flex items-center justify-between gap-1 text-[11px] mb-1">
                  <span className="flex items-center gap-1 text-[#AEC0C1] font-medium truncate">
                    <Flame className="w-3 h-3 shrink-0" style={{ color: soulSummary.stressColor }} />
                    <span>Stress</span>
                  </span>
                  <span
                    data-testid="inspector-stress-tier"
                    className="px-1.5 py-0.5 rounded text-[10px] font-bold leading-none shrink-0"
                    style={{
                      color: soulSummary.stressColor,
                      backgroundColor: `${soulSummary.stressColor}22`,
                    }}
                  >
                    {soulSummary.stressTier}
                  </span>
                </div>
                <div className="relative w-full h-1.5 bg-[#26363B] rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-200"
                    style={{
                      width: `${soulSummary.stressPct}%`,
                      backgroundColor: soulSummary.stressColor,
                    }}
                  />
                  <span className="absolute top-0 bottom-0 left-1/4 w-px bg-white/25" aria-hidden="true" />
                  <span className="absolute top-0 bottom-0 left-1/2 w-px bg-white/25" aria-hidden="true" />
                  <span className="absolute top-0 bottom-0 left-3/4 w-px bg-white/30" aria-hidden="true" />
                </div>
                <div className="mt-0.5 text-[10px] text-[#AEC0C1] rf-nums font-semibold">
                  {soulSummary.stress}/400
                </div>
              </div>

              <div className="min-w-0">
                <div className="flex items-center justify-between gap-1 text-[11px] mb-1">
                  <span className="flex items-center gap-1 text-[#AEC0C1] font-medium truncate">
                    <Brain className="w-3 h-3 shrink-0" style={{ color: soulSummary.focusColor }} />
                    <span>Focus</span>
                  </span>
                  <span className="rf-nums font-bold text-[#F1EDE2] shrink-0">
                    {soulSummary.focus}%
                  </span>
                </div>
                <div className="w-full h-1.5 bg-[#26363B] rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-200"
                    style={{
                      width: `${soulSummary.focus}%`,
                      backgroundColor: soulSummary.focusColor,
                    }}
                  />
                </div>
                <div className="mt-0.5 text-[10px] text-[#AEC0C1] rf-nums font-semibold">
                  Work {soulSummary.focusWorkSpeedMult.toFixed(2)}x
                  {soulSummary.coreMemoryCount > 0 ? ` · ${soulSummary.coreMemoryCount} Core` : ''}
                </div>
              </div>
            </div>
          </button>

          {/* Top 3 Defining CK3 Personality Vectors */}
          {soulSummary.topVectors.length > 0 && (
            <div
              data-testid="inspector-personality-vectors"
              className="flex items-center gap-1 flex-wrap px-0.5"
            >
              {soulSummary.topVectors.map((vec) => (
                <span
                  key={vec.axis}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-semibold rf-nums border ${
                    vec.value >= 0
                      ? 'bg-[#1A2A2E]/90 border-[#65B5CE]/35 text-[#D6EDF3]'
                      : 'bg-[#2A201E]/85 border-[#F1A543]/35 text-[#FFD29A]'
                  }`}
                >
                  {vec.chipText}
                </span>
              ))}
            </div>
          )}

          {/* Top Wildermyth Bond Chip */}
          {soulSummary.topBond && (
            <button
              type="button"
              data-testid="inspector-top-bond-chip"
              onClick={() => onOpenFullProfile(pawn.id, 'social')}
              title={soulSummary.topBond.effectDetail}
              className={`w-full min-h-[44px] px-2.5 py-1.5 rounded-xl border text-left flex items-center justify-between gap-2 transition ${
                soulSummary.topBond.isRival
                  ? 'bg-[#2A1B1A]/85 border-[#E56358]/45 hover:bg-[#35201E]/90'
                  : 'bg-[#182628]/85 border-[#71BD88]/40 hover:bg-[#1E3033]/90'
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[11px] font-bold">
                  <Heart
                    className={`w-3.5 h-3.5 shrink-0 ${
                      soulSummary.topBond.isRival ? 'text-[#F08076]' : 'text-[#E8AD55]'
                    }`}
                  />
                  <span
                    className={`truncate ${
                      soulSummary.topBond.isRival ? 'text-[#FFB4AC]' : 'text-[#F1EDE2]'
                    }`}
                  >
                    {soulSummary.topBond.chipText}
                  </span>
                </div>
                <div className="text-[10px] text-[#BEC9CD] truncate mt-0.5">
                  Lv {soulSummary.topBond.level}
                  {soulSummary.topBond.activeNow ? ' · Active Nearby' : ' · Bond Payoff'}
                </div>
              </div>
              <span
                className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-bold rf-nums ${
                  soulSummary.topBond.isRival
                    ? 'bg-[#E56358]/20 text-[#FFB4AC]'
                    : 'bg-[#71BD88]/20 text-[#9CE3B2]'
                }`}
              >
                {soulSummary.topBond.opinion >= 0
                  ? `+${soulSummary.topBond.opinion}`
                  : soulSummary.topBond.opinion}
              </span>
            </button>
          )}

          {/* Equipped Living Heirloom Chip */}
          {soulSummary.equippedHeirloom && (
            <button
              type="button"
              data-testid="inspector-heirloom-chip"
              onClick={() => onOpenFullProfile(pawn.id, 'gear')}
              className="w-full min-h-[44px] px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-[#242D2E]/95 to-[#182226]/95 border border-[#E8AD55]/45 hover:border-[#E8AD55]/75 text-left flex items-center justify-between gap-2 transition"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <Award
                    className="w-3.5 h-3.5 shrink-0"
                    style={{ color: qualityTierAccent(soulSummary.equippedHeirloom.qualityTier) }}
                  />
                  <span
                    className="px-1.5 py-0.5 rounded text-[10px] font-bold leading-none"
                    style={{
                      color: qualityTierAccent(soulSummary.equippedHeirloom.qualityTier),
                      backgroundColor: `${qualityTierAccent(soulSummary.equippedHeirloom.qualityTier)}22`,
                    }}
                  >
                    {soulSummary.equippedHeirloom.qualityLabel}
                  </span>
                  <span className="text-[11px] font-bold text-[#FFF4E0] truncate">
                    {soulSummary.equippedHeirloom.name}
                  </span>
                  {soulSummary.equippedHeirloom.inspired && (
                    <Star className="w-3 h-3 text-[#F0BE6A] fill-[#F0BE6A] shrink-0" />
                  )}
                </div>
                <div className="text-[10px] text-[#BEC9CD] truncate mt-0.5 rf-nums">
                  {soulSummary.equippedHeirloom.makersMark
                    ? `Mark: ${soulSummary.equippedHeirloom.makersMark}`
                    : `Forged by ${soulSummary.equippedHeirloom.makerName}`}
                  {' · '}
                  {soulSummary.equippedHeirloom.killCount}{' '}
                  {soulSummary.equippedHeirloom.killCount === 1 ? 'kill' : 'kills'}
                </div>
              </div>
              <span className="shrink-0 text-[10px] font-bold text-[#E8AD55] uppercase">
                Lineage
              </span>
            </button>
          )}

          {/* Compact Secrets & Leverage Hooks Pill (shown only when real secrets/hooks exist) */}
          {(soulSummary.secretsKnownCount > 0 ||
            soulSummary.hooksHeldCount > 0 ||
            soulSummary.hooksAgainstCount > 0) && (
            <button
              type="button"
              data-testid="inspector-secrets-hooks-chip"
              onClick={() => onOpenFullProfile(pawn.id, 'social')}
              className="w-full min-h-[44px] px-2.5 py-1.5 rounded-xl bg-[#211D2B]/85 border border-[#A799D6]/45 hover:bg-[#2B2438]/90 text-left flex items-center justify-between gap-2 transition"
            >
              <span className="flex items-center gap-1.5 text-[11px] font-semibold text-[#DDD6F3] min-w-0">
                <KeyRound className="w-3.5 h-3.5 text-[#A799D6] shrink-0" />
                <span className="truncate">
                  {[
                    soulSummary.secretsKnownCount > 0
                      ? `${soulSummary.secretsKnownCount} ${soulSummary.secretsKnownCount === 1 ? 'Secret' : 'Secrets'}`
                      : null,
                    soulSummary.hooksHeldCount > 0
                      ? `${soulSummary.hooksHeldCount} ${soulSummary.hooksHeldCount === 1 ? 'Hook' : 'Hooks'} Held`
                      : null,
                    soulSummary.hooksAgainstCount > 0
                      ? `${soulSummary.hooksAgainstCount} Against`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
              <span className="shrink-0 text-[10px] font-bold text-[#A799D6]">Social &rarr;</span>
            </button>
          )}
        </div>
      )}

      {/* Tap-to-Expand "Why Mood Dropped" Root-Cause & Recovery Drawer (RF-216) */}
      {inspectorSummary && inspectorSummary.mood.hasNegativeFactors && (
        <div
          data-testid="inspector-mood-drop-section"
          className="mt-1.5 rounded-xl bg-[#241B19]/85 border border-[#F1A543]/40 overflow-hidden"
        >
          <button
            type="button"
            data-testid="inspector-mood-drop-toggle"
            aria-expanded={moodDropExpanded}
            onClick={() => setMoodDropExpanded((prev) => !prev)}
            className="w-full min-h-[44px] px-2.5 py-1.5 flex items-center justify-between gap-2 text-left transition hover:bg-white/5"
          >
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-xs font-bold text-[#FFD08A]">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-[#F1A543]" />
                <span className="truncate">Why Mood Dropped</span>
              </span>
              {!moodDropExpanded && inspectorSummary.mood.primaryCause && (
                <span className="block text-[11px] text-[#E6CBC2] truncate mt-0.5">
                  {inspectorSummary.mood.primaryCause.label} ({inspectorSummary.mood.primaryCause.impactText})
                  {inspectorSummary.mood.causeCount > 1 ? ` · +${inspectorSummary.mood.causeCount - 1} more` : ''}
                </span>
              )}
            </span>
            <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-bold text-[#F08076] rf-nums">
              <span>{inspectorSummary.mood.totalNegativeDelta}</span>
              {moodDropExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </span>
          </button>
          {moodDropExpanded && (
            <div data-testid="inspector-mood-drop-details" className="px-2.5 pb-2.5 pt-1 border-t border-white/10 space-y-2">
              {inspectorSummary.mood.causes.map((cause) => (
                <div
                  key={cause.id}
                  className="rounded-lg bg-[#12181B]/80 border border-white/10 px-2 py-1.5 text-[11px] leading-snug"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#FFF4E8]">{cause.label}</span>
                    <span className="shrink-0 px-1.5 py-0.5 rounded bg-[#E56358]/20 text-[#FFB4AC] font-bold rf-nums">
                      {cause.impactText}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[#BEC9CD]">{cause.sourceSummary}</p>
                  <p className="mt-1 text-[#9CE3B2] font-medium">
                    Recovery: {cause.recoveryAction}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Progressive Disclosure: Observable Bonds, Permanent Scars & AI Alternatives */}
      {inspectorSummary && (inspectorSummary.hasBondsOrScars || inspectorSummary.aiWhy.alternatives.length > 0) && (
        <div
          data-testid="inspector-bonds-scars-section"
          className="mt-1.5 rounded-xl bg-[#11191C]/75 border border-white/10 overflow-hidden"
        >
          <button
            type="button"
            data-testid="inspector-bonds-scars-toggle"
            aria-expanded={bondsScarsExpanded}
            onClick={() => setBondsScarsExpanded((prev) => !prev)}
            className="w-full min-h-[44px] px-2.5 py-1.5 flex items-center justify-between gap-2 text-left transition hover:bg-white/5"
          >
            <span className="flex items-center gap-1.5 min-w-0 text-xs font-semibold text-[#D9E7EA]">
              <Users className="w-3.5 h-3.5 shrink-0 text-[#65B5CE]" />
              <span className="truncate">
                {[
                  inspectorSummary.bonds.length > 0
                    ? `${inspectorSummary.bonds.length} ${inspectorSummary.bonds.length === 1 ? 'Bond' : 'Bonds'}`
                    : null,
                  inspectorSummary.scars.length > 0
                    ? `${inspectorSummary.scars.length} ${inspectorSummary.scars.length === 1 ? 'Scar' : 'Scars'}`
                    : null,
                  inspectorSummary.aiWhy.alternatives.length > 0 ? 'AI Options' : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </span>
            <span className="shrink-0 text-[#AEC0C1]">
              {bondsScarsExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </span>
          </button>
          {bondsScarsExpanded && (
            <div data-testid="inspector-bonds-scars-panel" className="px-2.5 pb-2.5 pt-1 border-t border-white/10 space-y-2 text-[11px] leading-snug">
              {inspectorSummary.bonds.length > 0 && (
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#8FA3A8] mb-1">
                    Observable Bonds
                  </div>
                  <ul className="space-y-1">
                    {inspectorSummary.bonds.map((bond) => (
                      <li
                        key={bond.id}
                        className="rounded-lg bg-[#1A252A]/80 border border-white/5 px-2 py-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#F1EDE2] truncate">{bond.name}</span>
                          <span
                            className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              bond.tone === 'negative'
                                ? 'bg-[#E56358]/20 text-[#FFB4AC]'
                                : bond.tone === 'positive'
                                  ? 'bg-[#71BD88]/20 text-[#9CE3B2]'
                                  : 'bg-white/10 text-[#BEC9CD]'
                            }`}
                          >
                            {bond.relationLabel}
                            {bond.opinion !== undefined ? ` (${bond.opinion >= 0 ? '+' : ''}${bond.opinion})` : ''}
                          </span>
                        </div>
                        {bond.cueText && (
                          <p className="mt-0.5 text-[#BEC9CD]">{bond.cueText}</p>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {inspectorSummary.scars.length > 0 && (
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#8FA3A8] mb-1">
                    Scars &amp; Life Marks
                  </div>
                  <ul className="space-y-1">
                    {inspectorSummary.scars.map((scar) => (
                      <li
                        key={scar.id}
                        className="rounded-lg bg-[#1A252A]/80 border border-white/5 px-2 py-1"
                      >
                        <span className="font-semibold text-[#FFD08A]">{scar.label}</span>
                        {scar.detail && <span className="block text-[#BEC9CD]">{scar.detail}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {inspectorSummary.aiWhy.alternatives.length > 0 && (
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#8FA3A8] mb-1">
                    AI Considered Next
                  </div>
                  <p className="text-[#BEC9CD]">
                    {inspectorSummary.aiWhy.alternatives.join(' · ')}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Compact Combat Armor & Helmet Readiness Card */}
      {armorVm && (isColony || armorVm.totalArmorPct > 0 || armorVm.helmetKind !== null) && (
        isColony && !pawn.dead ? (
          <button
            type="button"
            data-testid="inspector-armor-helmet-card"
            onClick={() => onOpenFullProfile(pawn.id, 'gear')}
            className="mt-1.5 w-full min-h-[44px] px-2.5 py-2 rounded-xl bg-[#182429]/90 border border-[#65B5CE]/35 hover:border-[#65B5CE]/70 text-left transition space-y-1"
            aria-label={`Inspect ${pawn.name}'s combat armor and helmet gear`}
          >
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="flex items-center gap-1.5 text-[11px] font-bold text-[#F1EDE2] min-w-0">
                <Shield className="w-3.5 h-3.5 text-[#71BD88] shrink-0" />
                <span className="truncate">Armor &amp; Helmet</span>
              </span>
              <div className="flex items-center gap-1 shrink-0 rf-nums">
                <span
                  data-testid="inspector-armor-total"
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold leading-none ${
                    armorVm.totalArmorPct >= 30
                      ? 'bg-[#71BD88]/20 text-[#9CE3B2]'
                      : armorVm.totalArmorPct > 0
                        ? 'bg-[#65B5CE]/20 text-[#98DBEC]'
                        : 'bg-white/10 text-[#AEC0C1]'
                  }`}
                >
                  {armorVm.totalArmorPct}% Armor
                </span>
                {armorVm.headshotMitigationPct > 0 && (
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold leading-none bg-[#E8AD55]/20 text-[#FFE0A3]">
                    -{armorVm.headshotMitigationPct}% Headshot
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-[10px] text-[#BEC9CD] rf-nums">
              <span className="truncate">
                Helmet:{' '}
                <strong className="text-[#F1EDE2]">
                  {armorVm.helmetLabel}
                  {armorVm.helmetQualityLabel && armorVm.helmetQuality !== 'normal'
                    ? ` (${armorVm.helmetQualityLabel})`
                    : ''}
                </strong>
                {armorVm.helmetArmorPct > 0 ? ` +${armorVm.helmetArmorPct}%` : ''}
              </span>
              <span className="truncate">
                Coat: <strong className="text-[#F1EDE2]">{armorVm.coatLabel}</strong>
                {armorVm.coatArmorPct > 0 ? ` +${armorVm.coatArmorPct}%` : ''}
              </span>
              {armorVm.vestArmorPct > 0 && (
                <span className="truncate">
                  Vest: <strong className="text-[#71BD88]">{armorVm.vestLabel}</strong> +{armorVm.vestArmorPct}%
                </span>
              )}
              {armorVm.accuracyBonusPct > 0 && (
                <span className="text-[#98DBEC] font-semibold">+{armorVm.accuracyBonusPct}% Aim</span>
              )}
            </div>

            {(armorVm.coatTattered || (!armorVm.helmetKind && armorVm.stashHelmets.length > 0)) && (
              <div className="flex items-center flex-wrap gap-1.5 pt-0.5">
                {armorVm.coatTattered && (
                  <span
                    data-testid="inspector-tattered-coat-warning"
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#F1A543]/20 border border-[#F1A543]/50 text-[#FFD08A] text-[10px] font-bold"
                  >
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                    Tattered Coat (&lt;50%)
                  </span>
                )}
                {!armorVm.helmetKind && armorVm.stashHelmets.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-[#65B5CE]/18 border border-[#65B5CE]/40 text-[#98DBEC] text-[10px] font-semibold rf-nums">
                    {armorVm.stashHelmets.length} {armorVm.stashHelmets.length === 1 ? 'helmet' : 'helmets'} in rack
                  </span>
                )}
              </div>
            )}
          </button>
        ) : (
          <div
            data-testid="inspector-armor-helmet-card"
            className="mt-1.5 px-2.5 py-2 rounded-xl bg-[#182429]/80 border border-white/10 space-y-1"
          >
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="flex items-center gap-1.5 text-[11px] font-bold text-[#F1EDE2] min-w-0">
                <Shield className="w-3.5 h-3.5 text-[#71BD88] shrink-0" />
                <span className="truncate">Armor &amp; Helmet</span>
              </span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold leading-none bg-[#65B5CE]/20 text-[#98DBEC] rf-nums shrink-0">
                {armorVm.totalArmorPct}% Armor
              </span>
            </div>
            <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-[10px] text-[#BEC9CD] rf-nums">
              <span>Helmet: {armorVm.helmetLabel}</span>
              {armorVm.headshotMitigationPct > 0 && (
                <span>-{armorVm.headshotMitigationPct}% Headshot</span>
              )}
              <span>Coat: {armorVm.coatLabel}</span>
            </div>
          </div>
        )
      )}

      {/* Equipped Weapon Badge (P0-03: NO free weapon dropdown — links to Full Profile -> Gear) */}
      {(isColony || pawn.faction === 'raider' || isVisitorOrTrader) && (
        <div className="mt-1.5 flex items-center justify-between gap-2 px-2.5 py-0.5 min-h-[44px] rounded-xl bg-[#26363B]/75 border border-white/10">
          <div className="flex items-center gap-1.5 min-w-0">
            <Swords className="w-3.5 h-3.5 text-[#E8AD55] shrink-0" />
            <span className="text-[11px] font-semibold text-[#F1EDE2] truncate">
              {weaponDef.name}
            </span>
            {pawn.hasArmor && (
              <span
                className="inline-flex items-center gap-0.5 text-[11px] text-[#71BD88] shrink-0"
                title="Composite Vest Equipped (-35% incoming damage)"
              >
                <Shield className="w-3 h-3" />
              </span>
            )}
          </div>
          {isColony && !pawn.dead && (
            <button
              type="button"
              onClick={() => onOpenFullProfile(pawn.id, 'gear')}
              className="min-h-[44px] px-2 -mr-1.5 rounded-lg inline-flex items-center text-[11px] font-semibold text-[#E8AD55] hover:underline shrink-0"
              title="Equip owned armory stock or craft weapons in Full Profile → Gear"
            >
              Armory &rarr;
            </button>
          )}
        </div>
      )}

      </div>

      {/* Sticky Footer Action Row (pinned outside scroll body so Full Profile / Hold Here / Locate never clip at 390x844) */}
      <div
        data-testid="inspector-sticky-actions"
        className={`sticky bottom-0 z-10 shrink-0 border-t border-white/10 bg-[#1B272C]/98 ${
          isLandscape ? 'px-2 py-1.5' : 'px-3 py-2'
        }`}
      >
      {/* Colony Pawn Actions (>=44px touch targets; Locate ONLY shown when pawn is on the map) */}
      {isColony && !pawn.dead && (
        <div className="space-y-1.5">
          {isAway ? (
            <div className={`grid ${journey && !journey.isScout && onOpenWorld ? 'grid-cols-2' : 'grid-cols-1'} gap-1.5`}>
              <button
                type="button"
                onClick={() => onOpenFullProfile(pawn.id)}
                className="min-h-[44px] px-2.5 rounded-xl rim-btn-brass rim-display text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1 transition"
              >
                Full Profile
              </button>
              {journey && !journey.isScout && onOpenWorld && (
                <button
                  type="button"
                  onClick={() => onOpenWorld()}
                  aria-label="Open World Map"
                  title={journey.summary}
                  className="min-h-[44px] px-2.5 rounded-xl rim-btn-steel text-xs font-semibold flex items-center justify-center gap-1.5 transition"
                >
                  <Compass className="w-3.5 h-3.5 text-[#65B5CE] shrink-0" />
                  <span>World Map</span>
                </button>
              )}
            </div>
          ) : isLandscape ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onOpenFullProfile(pawn.id)}
                className="flex-1 min-w-0 min-h-[44px] px-2 rounded-xl rim-btn-brass rim-display text-[11px] font-bold uppercase tracking-wide whitespace-nowrap flex items-center justify-center transition"
              >
                Full Profile
              </button>
              <button
                type="button"
                onClick={handleToggleDraft}
                disabled={pawn.downed}
                className={`shrink-0 min-h-[44px] px-2.5 rounded-xl text-[11px] font-bold whitespace-nowrap flex items-center justify-center gap-1 transition disabled:opacity-40 ${
                  pawn.drafted
                    ? 'bg-[#65B5CE] text-[#11191C] border border-[#9CD5E8]'
                    : 'rim-btn-steel'
                }`}
              >
                <Crosshair className="w-3.5 h-3.5 shrink-0" />
                <span>{pawn.drafted ? 'Back to Work' : 'Hold Here'}</span>
              </button>
              <button
                type="button"
                onClick={() => onLocate(pawn.x, pawn.y)}
                aria-label={`Locate ${pawn.name}`}
                className="shrink-0 min-h-[44px] min-w-[44px] rounded-xl rim-btn-steel flex items-center justify-center transition"
              >
                <MapPin className="w-4 h-4 text-[#E8AD55] shrink-0" />
              </button>
            </div>
          ) : (
            <div className="rp-profile-actions flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => onOpenFullProfile(pawn.id)}
                className="flex-1 min-h-[44px] px-2.5 rounded-xl rim-btn-brass rim-display text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1 transition"
              >
                Full Profile
              </button>
              <button
                type="button"
                onClick={handleToggleDraft}
                disabled={pawn.downed}
                className={`min-w-[44px] min-h-[44px] px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition disabled:opacity-40 ${
                  pawn.drafted
                    ? 'bg-[#65B5CE] text-[#11191C] border border-[#9CD5E8]'
                    : 'rim-btn-steel'
                }`}
              >
                <Crosshair className="w-3.5 h-3.5 shrink-0" />
                <span>{pawn.drafted ? 'Back to Work' : 'Hold Here'}</span>
              </button>
              <button
                type="button"
                onClick={() => onLocate(pawn.x, pawn.y)}
                aria-label={`Locate ${pawn.name}`}
                className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl rim-btn-steel text-xs font-semibold flex items-center justify-center gap-1 transition"
              >
                <MapPin className="w-3.5 h-3.5 text-[#E8AD55] shrink-0" />
                <span>Locate</span>
              </button>
            </div>
          )}

          {needsMedical && !isAway && (
            <div className={`grid ${urgentPatient(pawn) ? 'grid-cols-2' : 'grid-cols-1'} gap-1.5`}>
              {urgentPatient(pawn) && (
                <button
                  type="button"
                  disabled={!criticalHelperInfo?.button}
                  onClick={handleRescue}
                  className="min-h-[44px] px-2.5 rounded-xl bg-[#71BD88]/20 border border-[#71BD88]/60 text-[#71BD88] hover:bg-[#71BD88]/30 text-xs font-bold flex items-center justify-center gap-1.5 transition"
                >
                  <HeartPulse className="w-4 h-4 shrink-0" />
                  <span>{criticalHelperInfo?.button ?? 'Check rescue'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleMedkit}
                disabled={medkitDisabled}
                title={medkitTooltip}
                className="min-h-[44px] px-2.5 rounded-xl bg-[#71BD88]/15 border border-[#71BD88]/50 text-[#F1EDE2] hover:bg-[#71BD88]/25 disabled:opacity-45 disabled:cursor-not-allowed text-xs font-bold flex flex-col items-center justify-center leading-tight transition"
              >
                <span className="flex items-center gap-1">
                  <HeartPulse className="w-3.5 h-3.5 text-[#71BD88]" />
                  <span>Medkit (1 Med)</span>
                </span>
                {isHardPaused && (
                  <span className="text-[11px] font-medium text-[#F1A543]">
                    Unpause to use
                  </span>
                )}
                {!isHardPaused && stabilized && (
                  <span className="text-[11px] font-medium text-[#AEC0C1] rf-nums">
                    {recoveryLabel}
                  </span>
                )}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Fallen Colony Pawn Action */}
      {isColony && pawn.dead && (
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onOpenFullProfile(pawn.id)}
            className="min-h-[44px] px-2.5 rounded-xl rim-btn-brass rim-display text-xs font-bold uppercase tracking-wider flex items-center justify-center transition"
          >
            Life &amp; Memorial
          </button>
          <button
            type="button"
            onClick={() => onLocate(pawn.x, pawn.y)}
            className="min-h-[44px] px-2.5 rounded-xl rim-btn-steel text-xs font-semibold flex items-center justify-center gap-1 transition"
          >
            <MapPin className="w-3.5 h-3.5 text-[#E8AD55]" />
            Locate
          </button>
        </div>
      )}

      {/* Downed Raider (Prisoner) Actions */}
      {isRaiderPrisoner && (
        <div className="space-y-1.5">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={handleRecruit}
              disabled={!canAffordRecruit}
              title={
                canAffordRecruit
                  ? `Recruit ${pawn.name} for ${recruitCost} Silver`
                  : `Need ${recruitCost} Silver (have ${Math.floor(state.resources.silver)})`
              }
              className="min-h-[44px] px-2 rounded-xl bg-[#71BD88] text-[#11191C] hover:brightness-105 disabled:opacity-40 text-xs font-bold flex items-center justify-center gap-1 transition rf-nums"
            >
              <UserPlus className="w-3.5 h-3.5 shrink-0" />
              <span>Recruit ({recruitCost} Ag)</span>
            </button>
            <button
              type="button"
              onClick={handleRansom}
              className="min-h-[44px] px-2 rounded-xl rim-btn-brass text-xs font-bold flex items-center justify-center gap-1 transition rf-nums"
            >
              <span>Ransom (+{ransomPayout} Ag)</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => onLocate(pawn.x, pawn.y)}
            className="w-full min-h-[44px] px-2.5 rounded-xl rim-btn-steel text-xs font-semibold flex items-center justify-center gap-1.5 transition"
          >
            <MapPin className="w-3.5 h-3.5 text-[#E8AD55]" />
            <span>Locate Prisoner</span>
          </button>
        </div>
      )}

      {/* Visitor / Trader Actions */}
      {isVisitorOrTrader && (
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={handleOpenVisitor}
            className="col-span-2 min-h-[44px] px-2.5 rounded-xl rim-btn-brass text-xs font-bold flex items-center justify-center gap-1.5 transition"
          >
            <UserCheck className="w-4 h-4 shrink-0" />
            <span>Inspect / Offer Shelter</span>
          </button>
          <button
            type="button"
            onClick={() => onLocate(pawn.x, pawn.y)}
            className="col-span-1 min-h-[44px] px-2 rounded-xl rim-btn-steel text-xs font-semibold flex items-center justify-center gap-1 transition"
          >
            <MapPin className="w-3.5 h-3.5 text-[#E8AD55]" />
            {!isLandscape && <span>Locate</span>}
          </button>
        </div>
      )}

      {/* Wildlife / Pet / Active Hostile fallback */}
      {!isColony && !isRaiderPrisoner && !isVisitorOrTrader && (
        <div>
          <button
            type="button"
            onClick={() => onLocate(pawn.x, pawn.y)}
            className="w-full min-h-[44px] px-3 rounded-xl rim-btn-steel text-xs font-semibold flex items-center justify-center gap-1.5 transition"
          >
            <MapPin className="w-3.5 h-3.5 text-[#E8AD55]" />
            <span>Locate on Map</span>
          </button>
        </div>
      )}
      </div>
    </div>
  );
};

export default ColonistInspector;
