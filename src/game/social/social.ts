import { settleKitchen } from '../recipes';
import { simulationRandom, simulationId } from '../simulation';
import {
  GameState,
  MentalBreakType,
  Pawn,
  PawnLifeStats,
  PawnMemory,
  ReciprocityOffer,
  RelationEdge,
  TechId,
  Tile,
  WorldNode,
} from '../types';
import { getColonyIndex, isTileIndoors, markGridDirty } from '../colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES, TECH_TREE } from '../constants';
import { emitLiving, handsFreeActive } from '../ai/living';
import { isAtCamp } from '../character/journey';
import { findPath, isTileWalkable } from '../pathfinding';
import { sound } from '../sound';
import {
  axisAdjective,
  BOND_ARCHETYPE_LABELS,
  canConverse,
  computePairCompatibility,
  courtshipStep,
  endRelationship,
  evaluateBondArchetype,
  forgeBondArchetype,
  getBondCombatModifiers,
  getCombatBondModifiers,
  getDominantPersonalityAxis,
  getPersonalityVectors,
  getWorkBondModifiers,
  PERSONALITY_AXES,
  type BondArchetype,
  type BondArchetypeSummary,
  type CombatBondModifiers,
  type CombatBondTrigger,
  type CopingMechanismId,
  type MemoryRingCategory,
  type MemoryRingEntry,
  type PairCompatibilityReport,
  type PawnPsychologyState,
  type PersonalityAxis,
  type PersonalityVectors,
  type WorkBondModifiers,
} from './bonds';
import {
  formatSecretRevealLine,
  getActorHooks,
  getHooksAgainst,
  recordLeaderConduct,
  recordWitnessedSecret,
  setLeaderDecreeStance,
  spreadWitnessGossip,
  stepSocietyAndSecrets,
  useSecretHook,
  type AuthorityCapacityReport,
  type HookActionKind,
  type HookStrength,
  type HookUseResult,
  type LeaderConductKind,
  type SecretHook,
  type SecretKind,
  type SocietySecretsTickResult,
  type WitnessGossipResult,
} from './societyLegacy16';
import type {
  StoryletDirectorResult,
  StoryletRecord,
} from './livingStories16';

export {
  axisAdjective,
  BOND_ARCHETYPE_LABELS,
  computePairCompatibility,
  evaluateBondArchetype,
  forgeBondArchetype,
  getActorHooks,
  getBondCombatModifiers,
  getCombatBondModifiers,
  getDominantPersonalityAxis,
  getHooksAgainst,
  getPersonalityVectors,
  getWorkBondModifiers,
  PERSONALITY_AXES,
  recordWitnessedSecret,
  setLeaderDecreeStance,
  spreadWitnessGossip,
  stepSocietyAndSecrets,
  useSecretHook,
  type AuthorityCapacityReport,
  type BondArchetype,
  type BondArchetypeSummary,
  type CombatBondModifiers,
  type CombatBondTrigger,
  type CopingMechanismId,
  type HookActionKind,
  type HookStrength,
  type HookUseResult,
  type LeaderConductKind,
  type MemoryRingCategory,
  type MemoryRingEntry,
  type PairCompatibilityReport,
  type PawnPsychologyState,
  type PersonalityAxis,
  type PersonalityVectors,
  type SecretHook,
  type SecretKind,
  type SocietySecretsTickResult,
  type StoryletDirectorResult,
  type StoryletRecord,
  type WitnessGossipResult,
  type WorkBondModifiers,
};

const MAX_MEMORIES = 16;
const MILESTONES = new Set<PawnMemory['kind']>([
  'river_light', 'raid_survived', 'saved_life', 'owed_life', 'witnessed_death', 'wedding', 'romance',
  'kept_promise', 'broken_promise', 'reciprocity',
]);

function uid(prefix: string): string {
  const scoped = simulationId(prefix);
  if (scoped) return scoped;
  return `${prefix}_${simulationRandom().toString(36).slice(2, 8)}`;
}

function defaultLifeStats(joinedDay = 1): PawnLifeStats {
  return {
    joinedDay,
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
}

function upsertThought(
  pawn: Pawn,
  id: string,
  label: string,
  moodDelta: number,
  durationSec: number,
  now: number
): void {
  const existing = pawn.thoughts.find((t) => t.id === id);
  if (existing) {
    existing.label = label;
    existing.moodDelta = moodDelta;
    existing.expiresAt = now + durationSec;
  } else {
    pawn.thoughts.push({ id, label, moodDelta, expiresAt: now + durationSec });
  }
}

export function setSpeechBubble(
  pawn: Pawn,
  icon: string,
  gameTime: number,
  duration = 4.2,
  text?: string
) {
  pawn.speechBubble = { icon, text, until: gameTime + duration };
}

export function addPawnMemory(
  state: GameState,
  pawn: Pawn,
  entry: Omit<PawnMemory, 'id' | 'day' | 'hour' | 'expiresAt' | 'opinionDelta'> & {
    opinionDelta?: number;
    durationSec?: number;
  }
) {
  if (!pawn.memories) pawn.memories = [];
  // A single occurrence can have several perspectives (or a later act of
  // reciprocity). Replaying the same perspective must not pay twice.
  if (entry.eventId && pawn.memories.some(m => m.eventId === entry.eventId &&
      m.kind === entry.kind && m.otherId === entry.otherId)) return;
  const opDelta = entry.opinionDelta ?? 0;
  const mem: PawnMemory = {
    id: uid('mem'),
    ...(entry.eventId ? { eventId: entry.eventId } : {}),
    ...(entry.place ? { place: entry.place } : {}),
    kind: entry.kind,
    day: state.day,
    hour: state.hour,
    otherId: entry.otherId,
    otherName: entry.otherName,
    moodDelta: entry.moodDelta,
    opinionDelta: opDelta,
    expiresAt: state.gameTime + (entry.durationSec ?? 480),
    summary: entry.summary,
  };
  pawn.memories.unshift(mem);
  if (pawn.memories.length > MAX_MEMORIES) {
    // Keep the newest entry. Prefer evicting an older routine interaction over
    // a recent turning point, still bounding storage if every entry is important.
    for (let i = pawn.memories.length - 1; i > 0; i--) {
      const older = pawn.memories[i];
      // Mood expiration does not make a marriage or bereavement routine.
      const defining = older.kind === 'wedding' || older.kind === 'romance' || older.kind === 'witnessed_death';
      if (!defining && (!MILESTONES.has(older.kind) || older.expiresAt <= state.gameTime)) {
        pawn.memories.splice(i, 1);
        break;
      }
    }
    pawn.memories.length = MAX_MEMORIES;
  }
  if (pawn.faction === 'colony') {
    mirrorPawnMemoryToRing(state, pawn, mem);
  }
  if (entry.otherId && opDelta !== 0) {
    adjustRelation(state, pawn.id, entry.otherId, opDelta);
  }
}

export function getRelation(state: GameState, aId: string, bId: string): RelationEdge {
  if (!state.relationships) state.relationships = {};
  const row = state.relationships[aId];
  if (row && row[bId]) return row[bId];
  return {
    opinion: 0,
    status: 'stranger',
    lastInteractAt: 0,
    sharedEvents: 0,
  };
}

function deriveStatus(
  prev: RelationEdge['status'],
  opinion: number,
  sharedEvents: number
): RelationEdge['status'] {
  if (prev === 'ex') return 'ex';
  if (prev === 'spouse') return opinion < -35 ? 'ex' : 'spouse';
  if (prev === 'lover') return opinion < -20 ? 'ex' : 'lover';
  if (opinion <= -32) return 'rival';
  if (opinion >= 30) return 'friend';
  if (sharedEvents >= 1 || Math.abs(opinion) >= 8) return 'acquaintance';
  return 'stranger';
}

export function adjustRelation(
  state: GameState,
  aId: string,
  bId: string,
  delta: number,
  symmetric = false
): RelationEdge {
  if (aId === bId) {
    return { opinion: 0, status: 'stranger', lastInteractAt: state.gameTime, sharedEvents: 0 };
  }
  if (!state.relationships) state.relationships = {};
  if (!state.relationships[aId]) state.relationships[aId] = {};
  const cur = state.relationships[aId][bId] ?? {
    opinion: 0,
    status: 'stranger' as const,
    lastInteractAt: 0,
    sharedEvents: 0,
  };
  cur.opinion = Math.max(-100, Math.min(100, Math.round(cur.opinion + delta)));
  cur.lastInteractAt = state.gameTime;
  cur.sharedEvents += 1;
  const previous = cur.status;
  cur.status = deriveStatus(previous, cur.opinion, cur.sharedEvents);
  if (cur.status === 'ex' && previous !== 'ex') endRelationship(state, aId, bId);
  state.relationships[aId][bId] = cur;

  if (symmetric) {
    adjustRelation(state, bId, aId, Math.round(delta * 0.9), false);
  }
  return cur;
}

export function getColonistBonds(
  state: GameState,
  pawnId: string
): Array<{ other: Pawn; edge: RelationEdge }> {
  const rels = state.relationships?.[pawnId];
  if (!rels) return [];
  const list: Array<{ other: Pawn; edge: RelationEdge }> = [];
  for (const [otherId, edge] of Object.entries(rels)) {
    const other = state.pawns.find((p) => p.id === otherId);
    if (other) list.push({ other, edge });
  }
  list.sort((a, b) => Math.abs(b.edge.opinion) - Math.abs(a.edge.opinion));
  return list;
}

export function performSocialInteraction(
  state: GameState,
  a: Pawn,
  b: Pawn,
  addThoughtFn: (p: Pawn, id: string, label: string, delta: number, dur: number, now: number) => void,
  pushAlertFn: (
    s: GameState,
    title: string,
    detail: string,
    sev: 'info' | 'good' | 'warn' | 'danger',
    fx?: number,
    fy?: number
  ) => void
) {
  if (!canConverse(a,b)) return;
  const edgeAB = getRelation(state, a.id, b.id);
  const edgeBA = getRelation(state, b.id, a.id);
  const preOpinionAB = edgeAB.opinion;
  const preOpinionBA = edgeBA.opinion;
  // Both pawns can finish the same conversation a frame apart.
  if (edgeAB.sharedEvents > 0 && state.gameTime - edgeAB.lastInteractAt < 4) return;

  // Restore social & joy needs for both
  a.social = Math.min(100, (a.social ?? 70) + 16);
  b.social = Math.min(100, (b.social ?? 70) + 14);
  a.joy = Math.min(100, (a.joy ?? 70) + 7);
  b.joy = Math.min(100, (b.joy ?? 70) + 6);

  // Secret trait reveal over campfire gossip!
  if (a.secretTrait && !a.secretTrait.revealed && simulationRandom() < 0.14) {
    a.secretTrait.revealed = true;
    setSpeechBubble(a, '🤫', state.gameTime, 5, 'Secret!');
    setSpeechBubble(b, '😲', state.gameTime, 5);
    pushAlertFn(
      state,
      `Secret Revealed: ${a.name}`,
      formatSecretRevealLine(b.name, a.name, a.secretTrait.label, 'during campfire chatter'),
      'warn',
      a.x,
      a.y
    );
    addPawnMemory(state, b, {
      kind: 'chat',
      otherId: a.id,
      otherName: a.name,
      moodDelta: 0,
      opinionDelta: a.secretTrait.id === 'field_hero' ? 14 : -6,
      summary: `Uncovered ${a.name}'s secret: ${a.secretTrait.label}.`,
    });
    return;
  }

  const pairCompat = computePairCompatibility(a, b);
  const bumpBondXp = (deltaXp: number) => {
    const ab = state.relationships?.[a.id]?.[b.id];
    const ba = state.relationships?.[b.id]?.[a.id];
    const scaled = Math.max(1, Math.round(deltaXp * pairCompat.fascination));
    if (ab) {
      ab.bondXp = Math.min(500, (ab.bondXp ?? 0) + scaled);
      ab.fascination = pairCompat.fascination;
    }
    if (ba) {
      ba.bondXp = Math.min(500, (ba.bondXp ?? 0) + scaled);
      ba.fascination = pairCompat.fascination;
    }
  };

  // Negative clash check (Abrasive, rivals, or stressed)
  const negativeChance =
    (a.trait === 'Abrasive' ? 0.34 : 0.06) +
    (edgeAB.opinion < -20 ? 0.25 : 0) +
    (a.mood < 35 ? 0.18 : 0) -
    (a.trait === 'Kind' || b.trait === 'Kind' ? 0.25 : 0);

  if (simulationRandom() < Math.max(0, negativeChance)) {
    // Insult or non-lethal Social Fight! Negative compatibility accelerates rivalry polarization.
    const clashScale = pairCompat.compatibility < -1.0 ? 1 + Math.min(0.65, Math.abs(pairCompat.compatibility) * 0.14) : 1;
    adjustRelation(state, a.id, b.id, -Math.round(10 * clashScale));
    bumpBondXp(14);
    evaluateBondArchetype(state, a, b);
    evaluateBondArchetype(state, b, a);
    setSpeechBubble(a, '💢', state.gameTime, 4.5, 'Insult!');
    setSpeechBubble(b, '😠', state.gameTime, 4.5);
    addThoughtFn(b, `insult_${a.id}`, `Insulted by ${a.name}`, -6, 120, state.gameTime);
    addPawnMemory(state, b, {
      kind: 'insult',
      otherId: a.id,
      otherName: a.name,
      moodDelta: -6,
      opinionDelta: -8,
      summary: `${a.name} insulted me harshly on Day ${state.day}.`,
    });
    if (b.psych) {
      b.psych.stress = Math.min(400, b.psych.stress + 8);
      b.psych.stressLevel = getStressLevel(b.psych.stress);
    }
    state.floatingTexts.push({
      x: b.x,
      y: b.y - 0.7,
      text: `💢 ${a.name} insulted ${b.name}`,
      color: '#fda4af',
      life: 2.0,
      maxLife: 2.0,
    });

    // If deep rivals, spark a non-lethal brawl!
    if (edgeAB.opinion <= -35 && !a.drafted && !b.drafted && simulationRandom() < 0.4) {
      a.hp = Math.max(25, a.hp - 12);
      b.hp = Math.max(25, b.hp - 12);
      sound.play('hit');
      setSpeechBubble(a, '🥊', state.gameTime, 5, 'Brawl!');
      setSpeechBubble(b, '🥊', state.gameTime, 5, 'Brawl!');
      addPawnMemory(state, a, {
        kind: 'social_fight',
        otherId: b.id,
        otherName: b.name,
        moodDelta: -4,
        opinionDelta: -6,
        summary: `Got into a fistfight with ${b.name} on Day ${state.day}.`,
      });
      bumpBondXp(22);
      evaluateBondArchetype(state, a, b);
      evaluateBondArchetype(state, b, a);
      pushAlertFn(
        state,
        `Social Fight: ${a.name} vs ${b.name}`,
        `Rivals ${a.name} and ${b.name} came to blows! Both suffered bruises.`,
        'warn',
        a.x,
        a.y
      );
    }
    return;
  }

  // Positive bonding / comfort / romance / wedding!
  const socialBoost = a.trait === 'Socialite' || b.trait === 'Socialite' ? 14 : 8;
  const edictBoost = state.activeEdict === 'generous_rations' ? 4 : 0;
  const recovering = edgeAB.opinion < 0 && (a.origin?.socialSkill === 0 || b.origin?.socialSkill === 0);
  const boost = recovering ? 3 : socialBoost + edictBoost;

  // Comforting a sad colonist
  if ((b.mood < 42 || (b.mourning?.until ?? 0) > state.gameTime) &&
      (a.trait === 'Kind' || edgeAB.opinion >= 20)) {
    adjustRelation(state, a.id, b.id, boost);
    bumpBondXp(14);
    evaluateBondArchetype(state, a, b);
    evaluateBondArchetype(state, b, a);
    setSpeechBubble(a, '💛', state.gameTime, 4.5, 'I’m here.');
    setSpeechBubble(b, '💛', state.gameTime, 4.5);
    addThoughtFn(b, 'comforted', `Comforted by ${a.name}`, 8, 120, state.gameTime);
    if (b.psych) {
      b.psych.stress = Math.max(0, b.psych.stress - 14);
      b.psych.stressLevel = getStressLevel(b.psych.stress);
    }
    addPawnMemory(state, b, {
      kind: 'chat',
      otherId: a.id,
      otherName: a.name,
      moodDelta: 8,
      opinionDelta: 10,
      summary: `${a.name} comforted me when I was feeling low.`,
    });
    return;
  }

  const stage = courtshipStep(state,a,b);
  if (stage === 'a-declines' || stage === 'b-declines') {
    const [decliner, listener] = stage === 'a-declines' ? [a,b] : [b,a];
    setSpeechBubble(decliner, '💬', state.gameTime, 4.5, 'Not yet.');
    addPawnMemory(state, listener, {
      kind:'chat', otherId:decliner.id, otherName:decliner.name, moodDelta:0,
      summary:`${decliner.name} asked for more time. I agreed to wait.`,
    });
    adjustRelation(state, a.id, b.id, 0, true);
    return;
  }
  if (stage === 'romance') {
    setSpeechBubble(a, '❤️', state.gameTime, 6, 'Lovers!');
    setSpeechBubble(b, '❤️', state.gameTime, 6, 'Lovers!');
    addThoughtFn(a, `lover_${b.id}`, `In love with ${b.name}`, 12, 360, state.gameTime);
    addThoughtFn(b, `lover_${a.id}`, `In love with ${a.name}`, 12, 360, state.gameTime);
    addPawnMemory(state, a, {
      kind: 'romance',
      otherId: b.id,
      otherName: b.name,
      moodDelta: 12,
      opinionDelta: 12,
      summary: `Fell in love with ${b.name} on Day ${state.day}!`,
    });
    addPawnMemory(state, b, {
      kind: 'romance',
      otherId: a.id,
      otherName: a.name,
      moodDelta: 12,
      opinionDelta: 12,
      summary: `Fell in love with ${a.name} on Day ${state.day}!`,
    });
    bumpBondXp(30);
    evaluateBondArchetype(state, a, b);
    evaluateBondArchetype(state, b, a);
    sound.play('research');
    pushAlertFn(
      state,
      `New Lovers: ${a.name} & ${b.name}`,
      `${a.name} and ${b.name} confessed their feelings! (+12 Mood each)`,
      'good',
      a.x,
      a.y
    );
    return;
  }

  if (stage === 'wedding') {
    state.stats.weddingsHeld = (state.stats.weddingsHeld ?? 0) + 1;
    sound.play('research');
    setSpeechBubble(a, '💍', state.gameTime, 7, 'Married!');
    setSpeechBubble(b, '💍', state.gameTime, 7, 'Married!');
    for (const col of state.pawns) {
      if (col.faction === 'colony' && !col.dead && !col.downed && isAtCamp(col) &&
          col.job.type !== 'sleep' && Math.hypot(col.x - a.x,col.y - a.y) <= 6) {
        const partner = col === a ? b : col === b ? a : null;
        addThoughtFn(col, partner ? 'wedding_' + partner.id : 'wedding_party',
          partner ? `Married ${partner.name}` : `Attended ${a.name} & ${b.name}'s wedding!`, 15, 260, state.gameTime);
        col.joy = 100;
        col.social = 100;
        if (col.psych) {
          col.psych.stress = Math.max(0, col.psych.stress - 22);
          col.psych.stressLevel = getStressLevel(col.psych.stress);
        }
        setSpeechBubble(col, '🎉', state.gameTime, 5);
      }
    }
    addPawnMemory(state, a, {
      kind: 'wedding',
      otherId: b.id,
      otherName: b.name,
      moodDelta: 18,
      opinionDelta: 20,
      summary: `Married ${b.name} in a joyful frontier ceremony on Day ${state.day}!`,
    });
    addPawnMemory(state, b, {
      kind: 'wedding',
      otherId: a.id,
      otherName: a.name,
      moodDelta: 18,
      opinionDelta: 20,
      summary: `Married ${a.name} in a joyful frontier ceremony on Day ${state.day}!`,
    });
    bumpBondXp(50);
    evaluateBondArchetype(state, a, b);
    evaluateBondArchetype(state, b, a);
    pushAlertFn(
      state,
      `Colony Wedding: ${a.name} & ${b.name}!`,
      `Nearby guests celebrated the ceremony. (+15 Mood for guests)`,
      'good',
      a.x,
      a.y
    );
    return;
  }

  // Normal friendly chat: symmetric Wildermyth fascination accelerates bond growth
  const compatBoost =
    pairCompat.compatibility > 1.25
      ? Math.round(boost * (1 + Math.min(0.28, (pairCompat.compatibility - 1.25) * 0.06)))
      : boost;
  adjustRelation(state, a.id, b.id, compatBoost, true);
  bumpBondXp(10);
  evaluateBondArchetype(state, a, b);
  evaluateBondArchetype(state, b, a);
  crystallizeSocialChatMilestones(state, a, b);
  if (a.psych) {
    a.psych.stress = Math.max(0, a.psych.stress - 5);
    a.psych.stressLevel = getStressLevel(a.psych.stress);
  }
  if (b.psych) {
    b.psych.stress = Math.max(0, b.psych.stress - 5);
    b.psych.stressLevel = getStressLevel(b.psych.stress);
  }

  // Organic Norland witness-only gossip if active secrets/claims already exist (0 extra RNG!)
  const legacyRaw = (state as GameState & { societyLegacy16?: { secrets: unknown[]; opinionClaims: unknown[] } }).societyLegacy16;
  if (legacyRaw && (legacyRaw.secrets.length > 0 || legacyRaw.opinionClaims.length > 0)) {
    const gossip = spreadWitnessGossip(state, a, b, { maxDistance: 4 });
    if (!gossip.spread) {
      spreadWitnessGossip(state, b, a, { maxDistance: 4 });
    }
  }

  const chatIcons = ['💬', '😄', '☕', '🤝'];
  const ic = chatIcons[Math.floor(simulationRandom() * chatIcons.length)];
  setSpeechBubble(a, ic, state.gameTime, 4.0);
  setSpeechBubble(b, '😄', state.gameTime, 4.0);
  addThoughtFn(a, 'good_chat', `Nice chat with ${b.name}`, 4, 90, state.gameTime);
  addThoughtFn(b, 'good_chat', `Nice chat with ${a.name}`, 4, 90, state.gameTime);

  // Wave 22: Purposeful Socialization -> Eureka Breakthroughs, RimWorld Inspirations & Evening Innovation Pitches (0 extra RNG!)
  const eurekaWinnerId = maybeTriggerEurekaBreakthrough(state, a, b);
  const inspiredWinnerId = maybeTriggerColonyInspiration(
    state,
    a,
    b,
    preOpinionAB,
    preOpinionBA,
    addThoughtFn,
    eurekaWinnerId,
  );
  if ((state.hour >= 17 || state.hour < 6) && eurekaWinnerId !== a.id && inspiredWinnerId !== a.id) {
    const pitch = evaluateColonyInnovationPitch(state, a, b);
    if (pitch) {
      const shortPitch = pitch.pitch.length <= 72 ? pitch.pitch : `${pitch.pitch.slice(0, 69).trim()}...`;
      setSpeechBubble(a, '💬', state.gameTime, 4.8, shortPitch);
    }
  }
}

export function triggerRichMentalBreak(
  state: GameState,
  pawn: Pawn,
  addThoughtFn: (p: Pawn, id: string, label: string, delta: number, dur: number, now: number) => void,
  pushAlertFn: (
    s: GameState,
    title: string,
    detail: string,
    sev: 'info' | 'good' | 'warn' | 'danger',
    fx?: number,
    fy?: number
  ) => void
) {
  if (!isAtCamp(pawn)) return;
  let kind: MentalBreakType = 'daze';
  if (pawn.trait === 'Gourmand' && state.resources.meal > 0) {
    kind = 'food_binge';
  } else if (pawn.trait === 'Abrasive' && simulationRandom() < 0.65) {
    kind = 'insulting_spree';
  } else if (pawn.mood < 12 && (pawn.trait === 'Bloodlust' || simulationRandom() < 0.28)) {
    kind = 'berserk';
  } else {
    const roll = simulationRandom();
    if (roll < 0.32) kind = 'daze';
    else if (roll < 0.56) kind = 'food_binge';
    else if (roll < 0.78) kind = 'hide_in_room';
    else kind = 'insulting_spree';
  }

  pawn.mentalBreakType = kind;
  pawn.mentalBreakUntil = state.gameTime + (kind === 'berserk' ? 14 : 20);
  pawn.drafted = false;
  pawn.path = [];

  if (kind === 'food_binge') {
    if (state.resources.meal > 0) {
      state.resources.meal = Math.max(0, state.resources.meal - 2);
      settleKitchen(state,0,2);
      pawn.food = 100;
    }
    pawn.job = { type: 'wander_break', label: 'Mental Break: Food Binge' };
    setSpeechBubble(pawn, '🍖', state.gameTime, 7, 'Binge!');
    pushAlertFn(
      state,
      `Mental Break: ${pawn.name} (Food Binge)`,
      `${pawn.name} snapped from stress and raided the pantry (-2 Meals)!`,
      'warn',
      pawn.x,
      pawn.y
    );
  } else if (kind === 'insulting_spree') {
    pawn.job = { type: 'wander_break', label: 'Mental Break: Insulting Spree' };
    setSpeechBubble(pawn, '🤬', state.gameTime, 7, 'Ranting!');
    const nearby = state.pawns.find(
      (o) => o.faction === 'colony' && !o.dead && isAtCamp(o) && o.id !== pawn.id
    );
    if (nearby) {
      adjustRelation(state, pawn.id, nearby.id, -16, true);
      addThoughtFn(nearby, 'verbal_abuse', `Berated by ${pawn.name}`, -7, 130, state.gameTime);
    }
    pushAlertFn(
      state,
      `Mental Break: ${pawn.name} (Insulting Spree)`,
      `${pawn.name} is lashing out at fellow colonists over low morale!`,
      'warn',
      pawn.x,
      pawn.y
    );
  } else if (kind === 'hide_in_room') {
    pawn.job = { type: 'wander_break', label: 'Mental Break: Hiding in Room' };
    setSpeechBubble(pawn, '😢', state.gameTime, 7, 'Leave me alone');
    pushAlertFn(
      state,
      `Mental Break: ${pawn.name} (Withdrawn)`,
      `${pawn.name} shut down emotionally and is hiding away to recover.`,
      'warn',
      pawn.x,
      pawn.y
    );
  } else if (kind === 'berserk') {
    pawn.job = { type: 'wander_break', label: 'Mental Break: Berserk Rage!' };
    setSpeechBubble(pawn, '🔥', state.gameTime, 7, 'BERSERK!');
    if (pawn.trait === 'Pyromaniac') {
      const tx = Math.floor(pawn.x);
      const ty = Math.floor(pawn.y);
      if (state.tiles[ty]?.[tx]) state.tiles[ty][tx].fire = 0.65;
    }
    pushAlertFn(
      state,
      `Mental Break: ${pawn.name} (Berserk!)`,
      `${pawn.name} lost control from extreme misery! Calm them or wait out the storm.`,
      'danger',
      pawn.x,
      pawn.y
    );
  } else {
    pawn.job = { type: 'wander_break', label: 'Mental Break: Sad Wander' };
    setSpeechBubble(pawn, '😞', state.gameTime, 7, 'Dazed...');
    pushAlertFn(
      state,
      `Mental Break: ${pawn.name} (Sad Wander)`,
      `${pawn.name} is wandering in a daze due to low mood!`,
      'warn',
      pawn.x,
      pawn.y
    );
  }

  addThoughtFn(pawn, 'catharsis', 'Catharsis after breakdown', 16, 180, state.gameTime);
  sound.play('alert');
}

type PushAlertCallback = (
  s: GameState,
  title: string,
  detail: string,
  sev: 'info' | 'good' | 'warn' | 'danger',
  fx?: number,
  fy?: number
) => void;

function emitSocialAlert(
  state: GameState,
  pushAlertFn: PushAlertCallback | undefined,
  title: string,
  detail: string,
  sev: 'info' | 'good' | 'warn' | 'danger',
  fx?: number,
  fy?: number
): void {
  if (pushAlertFn) {
    pushAlertFn(state, title, detail, sev, fx, fy);
    return;
  }
  state.alerts.unshift({
    id: uid('al'),
    title,
    detail,
    severity: sev,
    createdAt: state.gameTime,
    focusX: fx,
    focusY: fy,
  });
  if (state.alerts.length > 6) state.alerts.length = 6;
}

/**
 * Owed Life — Act 1: Records a life-saving rescue bond between rescuer and saved colonist.
 * Adds +18 mood / +35 opinion 'saved_life' memory, increments rescuer.lifeStats.alliesRescued,
 * sets saved.owedLifeTo, and initializes state.owedLifeArc if not already active.
 */
export function recordRescueBond(
  state: GameState,
  rescuer: Pawn,
  saved: Pawn,
  pushAlertFn?: PushAlertCallback
): boolean {
  if (!rescuer || !saved || rescuer.id === saved.id || rescuer.dead || saved.dead) {
    return false;
  }
  if (rescuer.faction !== 'colony' || saved.faction !== 'colony' || !isAtCamp(rescuer) || !isAtCamp(saved)) {
    return false;
  }

  const rescueEventId = uid('evt_rescue');
  addPawnMemory(state, saved, {
    kind: 'saved_life',
    eventId: rescueEventId,
    place: state.colonyName,
    otherId: rescuer.id,
    otherName: rescuer.name,
    moodDelta: 18,
    opinionDelta: 35,
    durationSec: 720,
    summary: `${rescuer.name} dragged me back from the brink on Day ${state.day}. I owe them my life.`,
  });
  upsertThought(saved, `saved_life_${rescuer.id}`, `Rescued by ${rescuer.name}`, 18, 420, state.gameTime);

  // Rescuer also feels closer to the comrade they saved
  // Record the same event on both timelines. addPawnMemory applies the existing
  // +14 once, so there is no second opinion reward for opening a profile.
  const returnedFavor = rescuer.owedLifeTo === saved.id;
  addPawnMemory(state, rescuer, {
    kind: 'saved_life',
    eventId: rescueEventId,
    place: state.colonyName,
    otherId: saved.id,
    otherName: saved.name,
    moodDelta: 8,
    opinionDelta: 14,
    durationSec: 720,
    summary: returnedFavor
      ? `${saved.name} once carried me to safety. Today I carried ${saved.name} home.`
      : `I carried ${saved.name} to safety on Day ${state.day}.`,
  });
  upsertThought(rescuer, `rescued_ally_${saved.id}`, `Saved ${saved.name}'s life`, 8, 260, state.gameTime);

  if (!rescuer.lifeStats) {
    rescuer.lifeStats = defaultLifeStats(1);
  }
  rescuer.lifeStats.alliesRescued += 1;
  saved.owedLifeTo = rescuer.id;
  evaluateBondArchetype(state, saved, rescuer);
  evaluateBondArchetype(state, rescuer, saved);

  setSpeechBubble(saved, '💛', state.gameTime, 5.5, 'Owe you!');
  setSpeechBubble(rescuer, '🤝', state.gameTime, 5.5, returnedFavor ? 'My turn.' : 'Got you!');

  if (!state.owedLifeArc) {
    state.owedLifeArc = {
      id: uid('arc_owed'),
      rescuerId: rescuer.id,
      rescuerName: rescuer.name,
      savedId: saved.id,
      savedName: saved.name,
      stage: 'bonded',
      triggeredDay: state.day,
    };
    emitSocialAlert(
      state,
      pushAlertFn,
      `Life Debt Forged: ${saved.name} → ${rescuer.name}`,
      `${saved.name} swore an Owed Life bond after ${rescuer.name}'s rescue (+18 Mood, +35 Opinion).`,
      'good',
      saved.x,
      saved.y
    );
  }

  return true;
}

/**
 * Owed Life — Act 2 progression: 1–2 days after 'bonded' (while both pawns are alive in the colony),
 * advances to 'quest_offered' and spawns the 'owed_life_kin' World Node so the player can
 * Promise Expedition, Delay, or Decline. Also resolves expired promised/delayed arcs.
 */
export function maybeAdvanceOwedLifeArc(
  state: GameState,
  pushAlertFn?: PushAlertCallback
): boolean {
  // Run once-per-day social depth progression (Core Memories, Wildermyth Bonds,
  // eyewitness-only Norland secrets/gossip, and LivingStories beats) during daily rollover.
  if (pushAlertFn && state.day >= 3 && lastDailyDepthTickDay.get(state) !== state.day) {
    lastDailyDepthTickDay.set(state, state.day);
    stepSocialDepthTick(state, { dtHours: 2, pushAlertFn, evaluateStorylets: state.day >= 5 });
  }

  const arc = state.owedLifeArc;
  if (!arc || arc.stage === 'resolved' || arc.stage === 'broken') {
    tickPromisesAndConsequences(state, pushAlertFn);
    return false;
  }

  const rescuer = state.pawns.find(
    (p) => p.id === arc.rescuerId && p.faction === 'colony' && !p.dead
  );
  const saved = state.pawns.find(
    (p) => p.id === arc.savedId && p.faction === 'colony' && !p.dead
  );

  // If either bonded colonist died or left, close the arc cleanly
  if (!rescuer || !saved) {
    arc.stage = 'resolved';
    arc.outcome = 'Ended in silence before the life debt could be fulfilled.';
    const kinNode = state.worldNodes?.find((n) => n.id === 'owed_life_kin');
    if (kinNode) kinNode.resolved = true;
    return false;
  }

  // Act 1 -> Act 2: 1 to 2 days after rescue bond
  if (arc.stage === 'bonded') {
    const daysElapsed = state.day - arc.triggeredDay;
    if (daysElapsed < 1) return false;
    if (daysElapsed === 1 && simulationRandom() > 0.65) return false;

    arc.stage = 'quest_offered';
    arc.expiresDay = state.day + 4;
    arc.nodeId = 'owed_life_kin';

    if (!state.worldNodes) state.worldNodes = [];
    const existingNode = state.worldNodes.find((n) => n.id === 'owed_life_kin');
    const kinNode: WorldNode = {
      id: 'owed_life_kin',
      name: `${saved.name}'s Missing Kin`,
      kind: 'signal',
      x: 62,
      y: 44,
      distanceDays: 1,
      risk: 'medium',
      mysteryStage: 0,
      clueText: `A flickering Drift-7 rescue signal from ${saved.name}'s missing kin pinned down in a relay canyon.`,
      discovered: true,
      resolved: false,
      rewardSummary: `Rescue ${saved.name}'s kin (new survivor or supplies) + Unbreakable Owed-Life Bond`,
    };
    if (existingNode) {
      Object.assign(existingNode, kinNode);
    } else {
      state.worldNodes.push(kinNode);
    }

    addPawnMemory(state, saved, {
      kind: 'owed_life',
      otherId: rescuer.id,
      otherName: rescuer.name,
      moodDelta: 2,
      opinionDelta: 6,
      durationSec: 600,
      summary: `Asked ${rescuer.name} and the colony to help rescue my missing kin on Drift-7.`,
    });
    setSpeechBubble(saved, '📡', state.gameTime, 6, 'Help my kin!');
    sound.play('alert');

    emitSocialAlert(
      state,
      pushAlertFn,
      `Owed Life: ${saved.name}'s Missing Kin`,
      `${saved.name} picked up a rescue signal from their missing kin and turned to ${rescuer.name}. Choose in Colony/World: Promise Expedition, Delay, or Decline.`,
      'info',
      saved.x,
      saved.y
    );
    return true;
  }

  // Promised arcs are evaluated via tickPromisesAndConsequences (triggers 'broken' stage & full fallout)
  if (arc.stage === 'promised') {
    const beforeStage = arc.stage;
    tickPromisesAndConsequences(state, pushAlertFn);
    return arc.stage !== beforeStage;
  }

  // Handle deadline expiry for delayed / unanswered offers if no expedition is already underway
  const expInFlight = Boolean(
    state.activeExpeditions?.some((e) => e.nodeId === 'owed_life_kin')
  );
  if (
    !expInFlight &&
    (arc.stage === 'delayed' || arc.stage === 'quest_offered') &&
    arc.expiresDay !== undefined &&
    state.day > arc.expiresDay
  ) {
    arc.stage = 'resolved';
    arc.outcome = 'The distress beacon went silent before a rescue team departed.';

    const kinNode = state.worldNodes?.find((n) => n.id === 'owed_life_kin');
    if (kinNode) kinNode.resolved = true;

    addPawnMemory(state, saved, {
      kind: 'grief',
      otherId: rescuer.id,
      otherName: rescuer.name,
      moodDelta: -8,
      opinionDelta: -8,
      durationSec: 600,
      summary: `My missing kin's signal went dark before we could send an expedition.`,
    });
    upsertThought(
      saved,
      'owed_life_expired',
      'Lost kin signal',
      -8,
      360,
      state.gameTime
    );
    emitSocialAlert(
      state,
      pushAlertFn,
      `Signal Lost: ${saved.name}'s Kin`,
      arc.outcome,
      'warn',
      saved.x,
      saved.y
    );
    return true;
  }

  return false;
}

const DEFIANT_TRAITS = new Set(['Brave', 'Steadfast', 'Volatile']);
const NON_SURVIVAL_JOBS = new Set([
  'haul',
  'clean',
  'mine',
  'chop',
  'build',
  'deconstruct',
  'repair',
  'sow',
  'harvest',
  'research',
  'cook',
]);

function applyBrokenPromiseFallout(
  state: GameState,
  pawn: Pawn,
  summary: string,
  otherId?: string,
  otherName?: string,
  pushAlertFn?: PushAlertCallback
): void {
  // Permanent broken_promise memory
  addPawnMemory(state, pawn, {
    kind: 'broken_promise',
    otherId,
    otherName,
    moodDelta: -16,
    opinionDelta: -28,
    durationSec: 9_999_999,
    summary,
  });
  pawn.promiseBrokenAtDay = state.day;
  upsertThought(
    pawn,
    'broken_promise_betrayed',
    'Broken promise — betrayed by leadership',
    -14,
    720,
    state.gameTime
  );

  // Leadership trust collapse (-25 with Mayor, or with all other colonists if no Mayor)
  const mayor = state.mayorId
    ? state.pawns.find(
        (p) => p.id === state.mayorId && p.faction === 'colony' && !p.dead && p.id !== pawn.id
      )
    : undefined;
  if (mayor) {
    if (mayor.id !== otherId) adjustRelation(state, pawn.id, mayor.id, -25, false);
  } else {
    for (const col of state.pawns) {
      if (col.faction === 'colony' && !col.dead && col.id !== pawn.id && col.id !== otherId) {
        adjustRelation(state, pawn.id, col.id, -25, false);
      }
    }
  }

  const isDefiant = DEFIANT_TRAITS.has(pawn.trait);
  setSpeechBubble(
    pawn,
    isDefiant ? '✊' : '💔',
    state.gameTime,
    7.0,
    isDefiant ? 'Betrayed!' : 'Broken vow...'
  );
  if (isDefiant && !pawn.drafted && NON_SURVIVAL_JOBS.has(pawn.job.type)) {
    pawn.job = { type: 'idle', label: 'Protesting broken promise' };
    pawn.path = [];
  }

  sound.play('alert');
  const consequenceDetail = isDefiant
    ? `${pawn.name} (${pawn.trait}) refuses non-survival chores in protest for 1 day (-14 Mood, -25 Leadership Opinion) after the colony broke its promise!`
    : `${pawn.name} lost faith in leadership (-14 Mood, -25 Opinion, -22 non-essential work motivation for 1 day) after the colony failed to honor its promise in time.`;

  emitSocialAlert(
    state,
    pushAlertFn,
    `Broken Promise: ${pawn.name} Lost Faith in Leadership!`,
    consequenceDetail,
    'danger',
    pawn.x,
    pawn.y
  );
}

/**
 * Evaluates active colony promises and Owed Life promise deadlines:
 * - Kept promises grant permanent 'kept_promise' memory and leadership loyalty boost.
 * - Broken promises transition owedLifeArc -> 'broken', inflict lasting mood/opinion fallout,
 *   set pawn.promiseBrokenAtDay, and trigger behavioral protest for defiant colonists.
 */
export function tickPromisesAndConsequences(
  state: GameState,
  pushAlertFn?: PushAlertCallback
): void {
  if (!state.activePromises) state.activePromises = [];
  const arc = state.owedLifeArc;

  // 1. Promise Kept: Owed Life arc resolved successfully while an active owed_life promise exists
  if (arc && arc.stage === 'resolved') {
    const matchingActive = state.activePromises.filter(
      (p) => p.kind === 'owed_life' && p.status === 'active'
    );
    const wasDeclinedOrSilenced = Boolean(
      arc.outcome && /declined|ended in silence|went silent/i.test(arc.outcome)
    );
    if (matchingActive.length > 0 && !wasDeclinedOrSilenced) {
      for (const prom of matchingActive) {
        prom.status = 'kept';
      }
      const saved = state.pawns.find((p) => p.id === arc.savedId && !p.dead);
      const rescuer = state.pawns.find((p) => p.id === arc.rescuerId && !p.dead);
      if (saved && !saved.memories?.some((m) => m.kind === 'kept_promise')) {
        addPawnMemory(state, saved, {
          kind: 'kept_promise',
          otherId: rescuer?.id,
          otherName: rescuer?.name,
          moodDelta: 14,
          opinionDelta: 20,
          durationSec: 1200,
          summary: `Leadership honored their promise to rescue my kin on Day ${state.day}.`,
        });
        upsertThought(
          saved,
          'kept_promise_loyalty',
          'Promise kept — loyal to colony',
          14,
          480,
          state.gameTime
        );
        const mayor = state.mayorId
          ? state.pawns.find(
              (p) => p.id === state.mayorId && p.faction === 'colony' && !p.dead && p.id !== saved.id
            )
          : undefined;
        if (mayor) {
          if (mayor.id !== rescuer?.id) adjustRelation(state, saved.id, mayor.id, 18, false);
        } else {
          for (const col of state.pawns) {
            if (col.faction === 'colony' && !col.dead && col.id !== saved.id && col.id !== rescuer?.id) {
              adjustRelation(state, saved.id, col.id, 10, false);
            }
          }
        }
        setSpeechBubble(saved, '🤝', state.gameTime, 5.5, 'Promise kept!');
      }
    }
  }

  // 2. Promise Broken: Owed Life promised deadline expired without launching expedition
  const expInFlight = Boolean(
    state.activeExpeditions?.some((e) => e.nodeId === 'owed_life_kin')
  );
  if (
    arc &&
    arc.stage === 'promised' &&
    !expInFlight &&
    !arc.consequenceApplied &&
    state.day > (arc.promiseDeadlineDay ?? arc.triggeredDay + 5)
  ) {
    arc.stage = 'broken';
    arc.consequenceApplied = true;
    arc.outcome = 'Colony failed to honor its promise in time.';

    const kinNode = state.worldNodes?.find((n) => n.id === 'owed_life_kin');
    if (kinNode) kinNode.resolved = true;

    for (const prom of state.activePromises) {
      if (prom.kind === 'owed_life' && prom.status === 'active') {
        prom.status = 'broken';
      }
    }

    const saved = state.pawns.find((p) => p.id === arc.savedId && !p.dead);
    const rescuer = state.pawns.find((p) => p.id === arc.rescuerId && !p.dead);
    if (saved) {
      applyBrokenPromiseFallout(
        state,
        saved,
        `Leadership broke their promise to rescue my kin before Day ${arc.promiseDeadlineDay ?? arc.triggeredDay + 5}.`,
        rescuer?.id,
        rescuer?.name,
        pushAlertFn
      );
    }
  }

  // 3. Any other non-owed_life active colony promises past deadline
  for (const prom of state.activePromises) {
    if (prom.status !== 'active' || prom.kind === 'owed_life') continue;
    if (state.day > prom.deadlineDay) {
      prom.status = 'broken';
      const pawn = state.pawns.find((p) => p.id === prom.pawnId && p.faction === 'colony' && !p.dead);
      if (pawn) {
        applyBrokenPromiseFallout(
          state,
          pawn,
          `Leadership failed to keep their promise: ${prom.label}.`,
          undefined,
          undefined,
          pushAlertFn
        );
      }
    }
  }
}

/**
 * Owed Life — Act 2 Player Decision Handler:
 * Promise Expedition (high loyalty + World Map target + 4-day promise deadline),
 * Delay (+2 days grace, mild worry),
 * or Decline (closes arc with betrayal mood/opinion fallout).
 */
export function respondToOwedLifeQuest(
  state: GameState,
  choice: 'promise' | 'delay' | 'decline',
  pushAlertFn?: PushAlertCallback
): string {
  const arc = state.owedLifeArc;
  if (!arc || arc.stage === 'resolved' || arc.stage === 'broken') return '';

  const rescuer = state.pawns.find((p) => p.id === arc.rescuerId && !p.dead);
  const saved = state.pawns.find((p) => p.id === arc.savedId && !p.dead);
  const kinNode = state.worldNodes?.find((n) => n.id === 'owed_life_kin');

  if (choice === 'promise') {
    const deadlineDay = state.day + 4;
    arc.stage = 'promised';
    arc.expiresDay = deadlineDay;
    arc.promiseDeadlineDay = deadlineDay;
    arc.consequenceApplied = false;
    if (kinNode) {
      kinNode.discovered = true;
      kinNode.resolved = false;
    }
    if (!state.activePromises) state.activePromises = [];
    const existingProm = state.activePromises.find(
      (p) => p.kind === 'owed_life' && p.pawnId === arc.savedId && p.status === 'active'
    );
    if (existingProm) {
      existingProm.deadlineDay = deadlineDay;
    } else {
      state.activePromises.push({
        id: uid('prom'),
        pawnId: arc.savedId,
        pawnName: arc.savedName,
        kind: 'owed_life',
        label: `Rescue ${arc.savedName}'s missing kin`,
        createdDay: state.day,
        deadlineDay,
        status: 'active',
      });
    }
    if (saved) {
      addPawnMemory(state, saved, {
        kind: 'owed_life',
        otherId: rescuer?.id,
        otherName: rescuer?.name,
        moodDelta: 12,
        opinionDelta: 18,
        durationSec: 600,
        summary: `Promised a rescue expedition to bring my kin home from the relay canyon by Day ${deadlineDay}!`,
      });
      upsertThought(saved, 'owed_life_promised', 'Colony promised to rescue my kin!', 12, 360, state.gameTime);
      setSpeechBubble(saved, '🌟', state.gameTime, 5.5, 'Thank you!');
    }
    sound.play('good');
    const msg = `Promised ${arc.savedName} a rescue expedition! Launch a team to "${arc.savedName}'s Missing Kin" on the World Map by Day ${deadlineDay}.`;
    emitSocialAlert(state, pushAlertFn, 'Rescue Expedition Promised', msg, 'good', saved?.x, saved?.y);
    return msg;
  }

  if (choice === 'delay') {
    arc.stage = 'delayed';
    arc.expiresDay = state.day + 2;
    if (saved) {
      if (rescuer) adjustRelation(state, saved.id, rescuer.id, -5, false);
      upsertThought(saved, 'owed_life_delayed', 'Kin rescue delayed', -4, 240, state.gameTime);
      setSpeechBubble(saved, '😟', state.gameTime, 5, 'Hurry...');
    }
    const msg = `Asked ${arc.savedName} to hold tight — the rescue beacon will remain active on the World Map for 2 more days.`;
    emitSocialAlert(state, pushAlertFn, 'Kin Rescue Delayed', msg, 'warn', saved?.x, saved?.y);
    return msg;
  }

  // Decline
  arc.stage = 'resolved';
  arc.outcome = 'Declined to launch a kin rescue expedition.';
  if (kinNode) kinNode.resolved = true;
  if (state.activePromises) {
    for (const prom of state.activePromises) {
      if (prom.kind === 'owed_life' && prom.status === 'active') {
        prom.status = 'broken';
      }
    }
  }
  if (saved) {
    addPawnMemory(state, saved, {
      kind: 'betrayal',
      otherId: rescuer?.id,
      otherName: rescuer?.name,
      moodDelta: -14,
      opinionDelta: -28,
      durationSec: 720,
      summary: `The colony refused to search for my missing kin despite everything we survived.`,
    });
    upsertThought(saved, 'owed_life_declined', 'Colony refused to save my kin', -14, 420, state.gameTime);
    setSpeechBubble(saved, '💔', state.gameTime, 6, 'Cold...');
  }
  sound.play('alert');
  const msg = `Declined the rescue mission. ${arc.savedName} is heartbroken (-14 Mood, -28 Opinion).`;
  emitSocialAlert(state, pushAlertFn, 'Kin Rescue Declined', msg, 'warn', saved?.x, saved?.y);
  return msg;
}

function findReciprocityBedSpot(
  state: GameState,
  helper: Pawn,
  beneficiary?: Pawn
): Tile | null {
  const anchorX =
    beneficiary && !beneficiary.dead && isAtCamp(beneficiary) ? beneficiary.x : helper.x;
  const anchorY =
    beneficiary && !beneficiary.dead && isAtCamp(beneficiary) ? beneficiary.y : helper.y;
  const ax = Math.floor(anchorX);
  const ay = Math.floor(anchorY);

  let bestTile: Tile | null = null;
  let bestScore = -Infinity;
  for (let radius = 1; radius <= 10; radius++) {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (Math.abs(dx) !== radius && Math.abs(dy) !== radius) continue;
        const tx = ax + dx;
        const ty = ay + dy;
        if (tx < 1 || ty < 1 || tx >= state.width - 1 || ty >= state.height - 1) continue;
        const tile = state.tiles[ty]?.[tx];
        if (!tile) continue;
        if (tile.terrain === 'water' || tile.structure || tile.blueprint) continue;
        if (tile.natural !== 'none') continue;
        if (!isTileWalkable(tile, 'colony')) continue;
        const indoors = isTileIndoors(state, tx, ty) ? 12 : 0;
        const dist = Math.hypot(tx + 0.5 - anchorX, ty + 0.5 - anchorY);
        const score = indoors - dist;
        if (score > bestScore) {
          bestTile = tile;
          bestScore = score;
        }
      }
    }
    if (bestTile && bestScore > 4) break;
  }

  return bestTile;
}

function findNearbyTreesForChop(state: GameState, helper: Pawn, count = 2): Tile[] {
  const trees: Array<{ tile: Tile; dist: number }> = [];
  for (let y = 1; y < state.height - 1; y++) {
    for (let x = 1; x < state.width - 1; x++) {
      const tile = state.tiles[y]?.[x];
      if (!tile) continue;
      if (tile.natural !== 'tree' || tile.designation !== 'none') continue;
      if (tile.structure || tile.blueprint) continue;
      const dist = Math.hypot(x + 0.5 - helper.x, y + 0.5 - helper.y);
      trees.push({ tile, dist });
    }
  }
  trees.sort((a, b) => a.dist - b.dist);
  return trees.slice(0, count).map((entry) => entry.tile);
}

/**
 * Evaluates whether a recovered/bonded colonist wants to offer a concrete act of
 * reciprocity to someone who saved or helped them, based strictly on real colony state.
 */
export function evaluateReciprocityForPawn(
  state: GameState,
  helperId: string,
  beneficiaryId: string,
  sourceEventId?: string
): ReciprocityOffer | null {
  if (!helperId || !beneficiaryId || helperId === beneficiaryId) return null;

  const helper = state.pawns.find((p) => p.id === helperId && p.faction === 'colony');
  if (!helper || helper.dead || helper.downed || !isAtCamp(helper)) {
    return null;
  }

  const beneficiary = state.pawns.find((p) => p.id === beneficiaryId);
  if (!beneficiary) return null;

  if (!state.reciprocityOffers) state.reciprocityOffers = [];
  const existing = state.reciprocityOffers.find(
    (o) => o.helperId === helperId && o.beneficiaryId === beneficiaryId
  );
  if (existing) return null;

  let kind: ReciprocityOffer['kind'] | null = null;
  let costWood = 0;
  let reason = '';

  if (beneficiary.dead) {
    const hasLivingLovedOne = Boolean(
      (beneficiary.bondedPetId &&
        state.pawns.some((p) => p.id === beneficiary.bondedPetId && !p.dead)) ||
        Object.entries(state.relationships?.[beneficiary.id] ?? {}).some(
          ([oid, edge]) =>
            oid !== helper.id &&
            (edge.status === 'lover' || edge.status === 'spouse') &&
            state.pawns.some((p) => p.id === oid && !p.dead)
        )
    );
    kind = hasLivingLovedOne ? 'watch_loved_one' : 'finish_project';
    costWood = 0;
    reason =
      kind === 'watch_loved_one'
        ? `${helper.name} wants to finish what ${beneficiary.name} started and watch over their loved ones.`
        : `${helper.name} wants to finish what ${beneficiary.name} started.`;
  } else {
    const livingPop = state.pawns.filter((p) => p.faction === 'colony' && !p.dead).length;
    const shelteredBeds = getColonyIndex(state).shelteredBeds;
    const wood = state.resources.wood ?? 0;

    const bedWoodCost = STRUCTURES.bed.cost.wood ?? 18;
    if (shelteredBeds < livingPop && wood >= bedWoodCost && helper.roles.builder !== false) {
      kind = 'build_bed';
      costWood = bedWoodCost;
      reason = `${helper.name} recovered and wants to build a bed for ${beneficiary.name}.`;
    } else if (wood < bedWoodCost) {
      kind = 'chop_timber';
      costWood = 0;
      reason = `${helper.name} wants to chop timber to repay ${beneficiary.name}.`;
    }
  }

  if (!kind) return null;

  const offer: ReciprocityOffer = {
    id: uid('recip'),
    eventId: sourceEventId || uid('evt_recip'),
    helperId: helper.id,
    helperName: helper.name,
    beneficiaryId: beneficiary.id,
    beneficiaryName: beneficiary.name,
    kind,
    status: 'pending',
    createdDay: state.day,
    reason,
    costWood,
  };
  state.reciprocityOffers.push(offer);
  return offer;
}

// The card, the inbox and the actual transaction consult the same current
// capacity. A blueprint protects a claim but is not a bed someone can use.
export function bedOfferState(s: GameState, offer: ReciprocityOffer) {
  if (offer.kind !== 'build_bed') return 'ready';
  const helper = s.pawns.find(p => p.id === offer.helperId);
  const guest = s.pawns.find(p => p.id === offer.beneficiaryId);
  if (!guest || guest.dead || guest.faction !== 'colony' || !helper || helper.dead ||
      helper.faction !== 'colony') return 'expired';
  const people = s.pawns.filter(p => p.faction === 'colony' && !p.dead).length;
  const index = getColonyIndex(s);
  if (index.shelteredBeds >= people) return 'fulfilled';
  if (index.shelteredBeds + index.blueprintBeds >= people ||
      s.autonomy?.projects.some(p => p.goal === 'dorm' && !p.paid &&
        p.status === 'gathering' && p.permissionId)) return 'committed';
  if (!isAtCamp(guest) || !isAtCamp(helper) || helper.downed || helper.drafted ||
      helper.roles.builder === false || helper.priorities?.builder === 0) return 'unavailable';
  const cost = STRUCTURES.bed.cost.wood ?? 18;
  if (offer.costWood != null && offer.costWood !== cost) return 'expired';
  const reserve = Math.max(0,s.autonomy?.policy.reserve ?? 0);
  const held = s.autonomy?.projects.reduce((n,p) =>
    !p.paid && p.status === 'gathering' && p.permissionId ? n + (p.cost.wood ?? 0) : n, 0) ?? 0;
  return s.resources.wood >= cost + reserve + held ? 'ready' : 'reserved';
}

export function reviewBedOffers(s: GameState) {
  if (!s.reciprocityOffers?.length) return;
  for (const offer of s.reciprocityOffers) {
    if (offer.kind !== 'build_bed' || !['pending','deferred'].includes(offer.status)) continue;
    const status = bedOfferState(s,offer);
    if (status === 'expired') offer.status = 'expired';
    if (status !== 'fulfilled') continue;
    offer.status = 'completed';
    const note = offer.helperName + ' wanted a bed for ' + offer.beneficiaryName +
      '. The crew provided enough sheltered beds. No extra wood spent.';
    offer.reason = note;
    // Keep the acknowledgement without assigning credit for someone else's
    // construction, or awarding a second relationship bonus for the rescue.
    (s.eventHistory ??= []).unshift({id:offer.id+'-covered',day:s.day,hour:s.hour,severity:'good',
      title:'A bed for ' + offer.beneficiaryName, detail:note,actorIds:[offer.helperId,offer.beneficiaryId]});
    if (s.eventHistory.length > 60) s.eventHistory.length = 60;
  }
}

export function pendingFavor(s: GameState) {
  return s.reciprocityOffers?.find(o => o.status === 'pending' && bedOfferState(s,o) === 'ready');
}

/**
 * Resolves a pending/deferred ReciprocityOffer:
 * - 'defer': marks status='deferred' with zero resource spent and bond preserved.
 * - 'accept': verifies helper & materials, executes real world action, writes shared eventId
 *   across reciprocity memory, relationship (+10), structure history (for build_bed), and Chronicle.
 */
export function respondToReciprocityOffer(
  state: GameState,
  offerId: string,
  decision: 'accept' | 'defer'
): boolean {
  reviewBedOffers(state);
  const offer = state.reciprocityOffers?.find((o) => o.id === offerId);
  if (!offer) return false;
  if (offer.status !== 'pending' && offer.status !== 'deferred') return false;

  if (decision === 'defer') {
    offer.status = 'deferred';
    return true;
  }

  const helper = state.pawns.find(
    (p) =>
      p.id === offer.helperId &&
      p.faction === 'colony' &&
      !p.dead &&
      !p.downed &&
      isAtCamp(p)
  );
  if (!helper) return false;

  const beneficiary = state.pawns.find((p) => p.id === offer.beneficiaryId);
  const beneficiaryName = beneficiary?.name ?? offer.beneficiaryName;

  if (offer.kind === 'build_bed') {
    if (bedOfferState(state,offer) !== 'ready') return false;
    const cost = STRUCTURES.bed.cost.wood ?? 18;
    if ((state.resources.wood ?? 0) < cost) return false;

    const spot = findReciprocityBedSpot(state, helper, beneficiary);
    if (!spot) return false;

    state.resources.wood -= cost;
    spot.blueprint = {
      structure: 'bed',
      progress: 0,
      workRequired: STRUCTURES.bed.work,
    };
    offer.targetX = spot.x;
    offer.targetY = spot.y;
    markGridDirty(state);

    if (!helper.drafted && (helper.job.type === 'idle' || helper.job.type === 'wander_break')) {
      helper.path = findPath(state, helper.x, helper.y, spot.x, spot.y, {
        adjacentOk: true,
        faction: 'colony',
      });
      helper.job = {
        type: 'build',
        targetX: spot.x,
        targetY: spot.y,
        progress: 0,
        progressMax: STRUCTURES.bed.work,
        label: `Building bed for ${beneficiaryName}`,
      };
    }

    setSpeechBubble(helper, '🛏️', state.gameTime, 5.5, `${beneficiaryName}, first bed's for you.`);
  } else if (offer.kind === 'chop_timber') {
    const trees = findNearbyTreesForChop(state, helper, 2);
    for (const tree of trees) {
      tree.designation = 'chop';
    }
    if (trees.length > 0) {
      offer.targetX = trees[0].x;
      offer.targetY = trees[0].y;
      markGridDirty(state);
      if (!helper.drafted && (helper.job.type === 'idle' || helper.job.type === 'wander_break')) {
        helper.path = findPath(state, helper.x, helper.y, trees[0].x, trees[0].y, {
          adjacentOk: true,
          faction: 'colony',
        });
        helper.job = {
          type: 'chop',
          targetX: trees[0].x,
          targetY: trees[0].y,
          progress: 0,
          progressMax: 100,
          label: `Chopping timber for ${beneficiaryName}`,
        };
      }
    }
    setSpeechBubble(
      helper,
      '🪓',
      state.gameTime,
      5.5,
      `Cutting timber to pay you back, ${beneficiaryName}.`
    );
  } else {
    // finish_project | watch_loved_one
    upsertThought(
      helper,
      `reciprocity_honor_${offer.beneficiaryId}`,
      `Honoring ${beneficiaryName}'s work`,
      8,
      360,
      state.gameTime
    );
    helper.mood = Math.min(100, helper.mood + 8);
    setSpeechBubble(
      helper,
      '🕯️',
      state.gameTime,
      5.5,
      `I won't let ${beneficiaryName}'s work go unfinished.`
    );
  }

  offer.status = 'accepted';

  const memorySummary =
    offer.kind === 'build_bed'
      ? `Started building a bed in ${state.colonyName} for ${beneficiaryName} to repay their help.`
      : offer.kind === 'chop_timber'
        ? `Marked timber in ${state.colonyName} to repay ${beneficiaryName}.`
        : `Vowed in ${state.colonyName} not to let ${beneficiaryName}'s work go unfinished.`;

  addPawnMemory(state, helper, {
    kind: 'reciprocity',
    eventId: offer.eventId,
    place: state.colonyName,
    otherId: offer.beneficiaryId,
    otherName: beneficiaryName,
    moodDelta: offer.kind === 'finish_project' || offer.kind === 'watch_loved_one' ? 8 : 6,
    opinionDelta: 0,
    durationSec: 1200,
    summary: memorySummary,
  });

  if (beneficiary && !beneficiary.dead) {
    addPawnMemory(state, beneficiary, {
      kind: 'reciprocity',
      eventId: offer.eventId,
      place: state.colonyName,
      otherId: helper.id,
      otherName: helper.name,
      moodDelta: 6,
      opinionDelta: 0,
      durationSec: 1200,
      summary:
        offer.kind === 'build_bed'
          ? `${helper.name} began building a bed for me in ${state.colonyName}.`
          : `${helper.name} stepped up to repay me in ${state.colonyName}.`,
    });
    adjustRelation(state, helper.id, beneficiary.id, 10, true);
  } else {
    adjustRelation(state, helper.id, offer.beneficiaryId, 10, false);
  }

  const title =
    offer.kind === 'build_bed'
      ? `Reciprocity: ${helper.name} Builds a Bed for ${beneficiaryName}`
      : offer.kind === 'chop_timber'
        ? `Reciprocity: ${helper.name} Cuts Timber for ${beneficiaryName}`
        : `Reciprocity: ${helper.name} Honors ${beneficiaryName}`;

  if (!state.eventHistory) state.eventHistory = [];
  state.eventHistory.unshift({
    id: offer.eventId,
    day: state.day,
    hour: state.hour,
    severity: 'good',
    title,
    detail: memorySummary,
    actorIds: [helper.id, offer.beneficiaryId],
    focusX: offer.targetX ?? helper.x,
    focusY: offer.targetY ?? helper.y,
  });
  if (state.eventHistory.length > 60) state.eventHistory.length = 60;

  if (!state.eventLog) state.eventLog = [];
  const hh = String(Math.floor(state.hour) % 24).padStart(2, '0');
  const mm = String(Math.floor((state.hour % 1) * 60)).padStart(2, '0');
  state.eventLog.unshift(`D${state.day} ${hh}:${mm} — ${title}: ${memorySummary}`);
  if (state.eventLog.length > 24) state.eventLog.length = 24;

  sound.play('good');
  return true;
}

// ============================================================================
// Wave 8 Track W8-C: CK3 Stress 0..400, Stress Preview Pills, DF Focus vs Mood,
// DF 8+8 Categorized Memory Ring & Norland Political Integration
// ============================================================================

export type StressThresholdKind =
  | 'none'
  | 'coping_break'
  | 'severe_crisis'
  | 'trait_mutation'
  | 'collapse';

export interface StressPreviewBreakdownItem {
  axis: PersonalityAxis;
  delta: number;
  label: string;
}

export interface StressPreviewPill {
  actionTag: string;
  stressDelta: number;
  dominantAxis: PersonalityAxis;
  axisLabel: string;
  pillText: string; // e.g. "+18 Stress (Compassionate)"
  projectedStress: number;
  projectedLevel: 0 | 1 | 2 | 3 | 4;
  crossesThreshold: boolean;
  breakdown: StressPreviewBreakdownItem[];
}

export interface StressTransitionResult {
  pawnId: string;
  previousStress: number;
  stress: number;
  previousLevel: 0 | 1 | 2 | 3 | 4;
  stressLevel: 0 | 1 | 2 | 3 | 4;
  thresholdTriggered: StressThresholdKind;
  copingMechanism?: CopingMechanismId;
  mutatedFromTrait?: string;
  mutatedToTrait?: string;
  rivalrySnapTargetId?: string;
  summary: string;
}

export interface RecordRingMemoryInput {
  id?: string;
  category: MemoryRingCategory;
  subjectKey?: string;
  intensity: number; // 1..100
  valence: number; // -100..100
  summary: string;
  otherId?: string;
  otherName?: string;
  forceCore?: boolean;
  coreOnly?: boolean;
}

export interface RecordRingMemoryResult {
  entry: MemoryRingEntry;
  consolidated: boolean;
  promotedToCore: boolean;
  vectorNudged?: { axis: PersonalityAxis; delta: number };
}

export interface LeaderHypocrisyJudgmentReport {
  ok: boolean;
  reason?: string;
  authority?: AuthorityCapacityReport;
  citizenReactions: Array<{
    pawnId: string;
    pawnName: string;
    honor: number;
    compassion: number;
    judgmentDelta: number;
    stressDelta: number;
    verdict: 'admiring' | 'tolerant' | 'skeptical' | 'condemning';
  }>;
}

export interface SocialDepthTickResult {
  focusUpdated: number;
  stressBreaks: number;
  gossip: SocietySecretsTickResult;
  storylet: StoryletDirectorResult;
}

const MAX_SHORT_RING = 8;
const MAX_CORE_RING = 8;

function clampNum(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

export function getStressLevel(stress: number): 0 | 1 | 2 | 3 | 4 {
  if (stress >= 400) return 4;
  if (stress >= 300) return 3;
  if (stress >= 200) return 2;
  if (stress >= 100) return 1;
  return 0;
}

export function peekPawnPsychology(pawn: Pawn): PawnPsychologyState {
  if (pawn.psych) return pawn.psych;
  return {
    stress: 0,
    focus: 75,
    stressLevel: 0,
    copingTraits: [],
    mutatedTraits: [],
    shortTermMemories: [],
    coreMemories: [],
  };
}

export function getPawnPsychology(pawn: Pawn): PawnPsychologyState {
  if (!pawn.psych) {
    pawn.psych = {
      stress: 0,
      focus: 75,
      stressLevel: 0,
      copingTraits: [],
      mutatedTraits: [],
      shortTermMemories: [],
      coreMemories: [],
    };
  }
  return pawn.psych;
}

/**
 * DF-style Focus vs Mood split:
 * Unmet personal needs (comfort, joy, social, rest, food) erode Focus (0..100) first,
 * degrading work speed and craft quality as an early warning before Stress breakdowns.
 */
export function updatePawnFocus(pawn: Pawn, dtHours = 1): number {
  const psych = getPawnPsychology(pawn);
  const comfort = pawn.comfort ?? 72;
  const joy = pawn.joy ?? 75;
  const social = pawn.social ?? 75;
  const food = pawn.food ?? 80;
  const rest = pawn.rest ?? 80;

  const targetFocus = clampNum(
    Math.round(comfort * 0.25 + joy * 0.25 + social * 0.18 + food * 0.16 + rest * 0.16 - psych.stress * 0.08),
    5,
    100
  );
  const step = clampNum(dtHours * 0.35, 0.05, 1);
  psych.focus = Math.round(clampNum(psych.focus + (targetFocus - psych.focus) * step, 0, 100));
  return psych.focus;
}

export function getPawnFocusWorkFactor(pawn: Pawn): {
  focus: number;
  workSpeedMultiplier: number;
  qualityShift: -1 | 0 | 1;
} {
  const focus = peekPawnPsychology(pawn).focus;
  const workSpeedMultiplier =
    focus >= 80
      ? 1.1
      : focus >= 55
        ? 1.0
        : focus >= 30
          ? 0.88
          : 0.74;
  const qualityShift: -1 | 0 | 1 = focus >= 85 ? 1 : focus < 30 ? -1 : 0;
  return { focus, workSpeedMultiplier, qualityShift };
}

/**
 * Action stress profile weights: positive weight means high positive axis value GAINS stress
 * from performing the action (and negative axis value RELIEVES stress).
 * Negative weight means high positive axis value RELIEVES stress (action aligns with their nature).
 */
const ACTION_STRESS_PROFILES: Record<string, Partial<Record<PersonalityAxis, number>>> = {
  execute_prisoner: { compassion: 0.42, honor: 0.24, zeal: -0.14 },
  harsh_rations: { compassion: 0.3, greed: -0.16, sociability: 0.14 },
  overtime_edict: { compassion: 0.22, ambition: -0.24, greed: -0.1 },
  generous_rations: { compassion: -0.24, greed: 0.28, sociability: -0.16 },
  turn_away_refugee: { compassion: 0.4, honor: 0.22, greed: -0.18 },
  shelter_refugee: { compassion: -0.28, greed: 0.24, sociability: -0.14 },
  break_promise: { honor: 0.48, compassion: 0.22, ambition: -0.1 },
  keep_promise: { honor: -0.32, greed: 0.16 },
  pardon_thief: { compassion: -0.26, honor: 0.24, zeal: 0.16 },
  exile_colonist: { compassion: 0.34, sociability: 0.24, honor: 0.16 },
  hoard_medicine: { compassion: 0.38, honor: 0.3, greed: -0.26 },
  share_medicine: { compassion: -0.3, greed: 0.3, honor: -0.18 },
  raid_caravan: { honor: 0.42, compassion: 0.32, greed: -0.28, courage: -0.12 },
  honor_truce: { honor: -0.28, courage: 0.14, zeal: 0.16 },
  burn_books: { curiosity: 0.46, zeal: -0.22, honor: 0.18 },
  fund_research: { curiosity: -0.34, greed: 0.22, zeal: 0.1 },
  steal_supplies: { honor: 0.44, greed: -0.26, compassion: 0.18 },
  volunteer_frontline: { courage: -0.32, ambition: -0.16, compassion: -0.12 },
  retreat_from_battle: { courage: 0.36, honor: 0.28, ambition: 0.16 },
  forgive_rival: { compassion: -0.26, honor: -0.14, ambition: 0.2 },
  blackmail_secret: { honor: 0.44, compassion: 0.24, ambition: -0.2, greed: -0.18 },
  expose_secret: { honor: -0.24, sociability: -0.14, compassion: 0.18 },
  luxury_feast: { honor: 0.26, compassion: 0.18, greed: -0.24 },
  shared_hardship: { honor: -0.24, compassion: -0.18, greed: 0.24 },
};

/**
 * CK3-style Stress Preview Pill computed BEFORE the player confirms a decision.
 * Example output pillText: "+18 Stress (Compassionate)" or "-12 Stress (Honorable)".
 */
export function previewChoiceStress(pawn: Pawn, actionTag: string): StressPreviewPill {
  const key = actionTag.trim().toLowerCase();
  const vec = getPersonalityVectors(pawn);
  const profile = ACTION_STRESS_PROFILES[key];
  const currentStress = peekPawnPsychology(pawn).stress;
  const currentLevel = getStressLevel(currentStress);

  const breakdown: StressPreviewBreakdownItem[] = [];
  let rawDelta = 0;

  if (profile) {
    for (const axis of PERSONALITY_AXES) {
      const weight = profile[axis];
      if (!weight) continue;
      const axisVal = vec[axis];
      const contribution = Math.round(axisVal * weight);
      if (contribution !== 0) {
        rawDelta += contribution;
        breakdown.push({
          axis,
          delta: contribution,
          label: axisAdjective(axis, axisVal),
        });
      }
    }
  } else {
    // Graceful deterministic fallback for custom/event tags
    const dom = getDominantPersonalityAxis(pawn);
    const harsh = /harsh|cruel|exec|betray|steal|exile|refuse|force|punish/i.test(key);
    const kind = /help|save|share|mercy|feast|honor|protect|study/i.test(key);
    const factor = harsh ? 0.28 : kind ? -0.22 : 0.1;
    const axis = harsh || kind ? 'compassion' : dom.axis;
    const contribution = Math.round(vec[axis] * factor);
    rawDelta = contribution;
    if (contribution !== 0) {
      breakdown.push({
        axis,
        delta: contribution,
        label: axisAdjective(axis, vec[axis]),
      });
    }
  }

  breakdown.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  const stressDelta = Math.round(clampNum(rawDelta, -65, 85));
  const top = breakdown[0];
  const dominantAxis: PersonalityAxis = top?.axis ?? getDominantPersonalityAxis(pawn).axis;
  const axisLabel = top?.label ?? axisAdjective(dominantAxis, vec[dominantAxis]);
  const sign = stressDelta > 0 ? '+' : '';
  const pillText =
    stressDelta === 0
      ? `0 Stress (${axisLabel})`
      : `${sign}${stressDelta} Stress (${axisLabel})`;

  const projectedStress = Math.round(clampNum(currentStress + stressDelta, 0, 400));
  const projectedLevel = getStressLevel(projectedStress);

  return {
    actionTag,
    stressDelta,
    dominantAxis,
    axisLabel,
    pillText,
    projectedStress,
    projectedLevel,
    crossesThreshold: projectedLevel > currentLevel,
    breakdown,
  };
}

export const previewDecisionStress = previewChoiceStress;

export function previewColonyChoiceStress(
  state: GameState,
  actionTag: string
): Array<{ pawnId: string; pawnName: string; preview: StressPreviewPill }> {
  return state.pawns
    .filter((p) => p.faction === 'colony' && !p.dead)
    .map((p) => ({
      pawnId: p.id,
      pawnName: p.name,
      preview: previewChoiceStress(p, actionTag),
    }));
}

function mapPawnMemoryKindToRingCategory(kind: PawnMemory['kind']): MemoryRingCategory {
  switch (kind) {
    case 'witnessed_death':
      return 'combat_loss';
    case 'raid_survived':
    case 'fought_together':
      return 'combat_triumph';
    case 'masterwork':
      return 'craft_triumph';
    case 'saved_life':
    case 'owed_life':
      return 'rescue';
    case 'betrayal':
    case 'broken_promise':
      return 'betrayal';
    case 'romance':
      return 'romance';
    case 'wedding':
      return 'wedding';
    case 'grief':
      return 'grief';
    case 'feast':
      return 'feast';
    case 'mentored':
      return 'mentorship';
    case 'insult':
    case 'social_fight':
      return 'scandal';
    default:
      return 'social';
  }
}

function vectorNudgeForCategory(
  category: MemoryRingCategory,
  valence: number
): { axis: PersonalityAxis; delta: number } | undefined {
  switch (category) {
    case 'combat_loss':
    case 'grief':
      return { axis: 'compassion', delta: -5 };
    case 'combat_triumph':
      return { axis: 'courage', delta: 6 };
    case 'rescue':
      return { axis: 'compassion', delta: 6 };
    case 'betrayal':
      return { axis: 'honor', delta: -6 };
    case 'romance':
    case 'wedding':
      return { axis: 'sociability', delta: 5 };
    case 'mentorship':
    case 'craft_triumph':
      return { axis: 'curiosity', delta: 5 };
    case 'scandal':
      return { axis: 'honor', delta: valence < 0 ? -4 : 4 };
    case 'hardship':
      return { axis: 'courage', delta: 5 };
    default:
      return undefined;
  }
}

function applyVectorShift(pawn: Pawn, axis: PersonalityAxis, delta: number): void {
  const psych = getPawnPsychology(pawn);
  if (!psych.vectorShifts) psych.vectorShifts = {};
  const next = Math.round(clampNum((psych.vectorShifts[axis] ?? 0) + delta, -60, 60));
  if (next === 0) delete psych.vectorShifts[axis];
  else psych.vectorShifts[axis] = next;
}

const DEFINING_RING_CATEGORIES = new Set<MemoryRingCategory>([
  'wedding',
  'romance',
  'rescue',
  'betrayal',
  'trait_mutation',
]);

/**
 * DF-style 8+8 Categorized Memory Ring:
 * - Up to 8 short-term slots, deduplicated by category + subjectKey (prevents trauma spam!)
 * - Up to 8 permanent core life memory slots; high-intensity or defining memories promote
 *   to coreMemories and subtly shift the colonist's 8-vector personality over time.
 */
export function recordRingMemory(
  state: GameState,
  pawn: Pawn,
  input: RecordRingMemoryInput
): RecordRingMemoryResult {
  const psych = getPawnPsychology(pawn);
  const subjectKey = (input.subjectKey ?? `${input.category}:${input.otherId ?? 'self'}`).slice(0, 40);
  const intensity = Math.round(clampNum(input.intensity, 1, 100));
  const valence = Math.round(clampNum(input.valence, -100, 100));
  const summary = input.summary.slice(0, 96);

  if (input.coreOnly) {
    const existingCore = psych.coreMemories.find(
      (c) => c.category === input.category && c.subjectKey === subjectKey
    );
    if (existingCore) {
      existingCore.count += 1;
      existingCore.day = state.day;
      existingCore.intensity = Math.max(existingCore.intensity, intensity);
      existingCore.summary = summary;
      return { entry: existingCore, consolidated: true, promotedToCore: false };
    }
    const coreEntry: MemoryRingEntry = {
      id: input.id ?? `c${state.day}_${psych.coreMemories.length + 1}`,
      category: input.category,
      subjectKey,
      day: state.day,
      intensity,
      valence,
      count: 1,
      summary,
      ...(input.otherId ? { otherId: input.otherId } : {}),
      ...(input.otherName ? { otherName: input.otherName } : {}),
      promotedToCore: true,
    };
    psych.coreMemories.unshift(coreEntry);
    if (psych.coreMemories.length > MAX_CORE_RING) {
      let evictIdx = psych.coreMemories.length - 1;
      let lowest = Infinity;
      for (let i = psych.coreMemories.length - 1; i >= 1; i--) {
        if (psych.coreMemories[i].intensity < lowest) {
          lowest = psych.coreMemories[i].intensity;
          evictIdx = i;
        }
      }
      psych.coreMemories.splice(evictIdx, 1);
    }
    const vectorNudged = vectorNudgeForCategory(coreEntry.category, coreEntry.valence);
    if (vectorNudged) {
      applyVectorShift(pawn, vectorNudged.axis, vectorNudged.delta);
    }
    return { entry: coreEntry, consolidated: false, promotedToCore: true, vectorNudged };
  }

  let consolidated = false;
  let entry = psych.shortTermMemories.find(
    (m) => m.category === input.category && m.subjectKey === subjectKey
  );

  if (entry) {
    consolidated = true;
    entry.count += 1;
    entry.day = state.day;
    entry.intensity = Math.round(clampNum(Math.max(entry.intensity, intensity) + 6, 1, 100));
    entry.valence = Math.round(clampNum((entry.valence + valence) / 2, -100, 100));
    entry.summary = summary;
  } else {
    entry = {
      id: input.id ?? `r${state.day}_${psych.shortTermMemories.length + psych.coreMemories.length + 1}`,
      category: input.category,
      subjectKey,
      day: state.day,
      intensity,
      valence,
      count: 1,
      summary,
      ...(input.otherId ? { otherId: input.otherId } : {}),
      ...(input.otherName ? { otherName: input.otherName } : {}),
    };
    psych.shortTermMemories.unshift(entry);
    if (psych.shortTermMemories.length > MAX_SHORT_RING) {
      // Evict oldest lowest-intensity short-term memory
      let evictIdx = psych.shortTermMemories.length - 1;
      let lowest = Infinity;
      for (let i = psych.shortTermMemories.length - 1; i >= 1; i--) {
        const score = psych.shortTermMemories[i].intensity + psych.shortTermMemories[i].day * 0.5;
        if (score < lowest) {
          lowest = score;
          evictIdx = i;
        }
      }
      psych.shortTermMemories.splice(evictIdx, 1);
    }
  }

  const shouldPromote =
    Boolean(input.forceCore) ||
    entry.intensity >= 75 ||
    (DEFINING_RING_CATEGORIES.has(input.category) && entry.intensity >= 55) ||
    (input.category === 'grief' && entry.intensity >= 65);

  let promotedToCore = false;
  let vectorNudged: { axis: PersonalityAxis; delta: number } | undefined;

  if (shouldPromote) {
    const existingCore = psych.coreMemories.find(
      (c) => c.category === entry!.category && c.subjectKey === entry!.subjectKey
    );
    if (existingCore) {
      existingCore.count = Math.max(existingCore.count, entry.count);
      existingCore.intensity = Math.max(existingCore.intensity, entry.intensity);
      existingCore.day = state.day;
      existingCore.summary = entry.summary;
    } else {
      const coreCopy: MemoryRingEntry = {
        ...entry,
        promotedToCore: true,
      };
      entry.promotedToCore = true;
      psych.coreMemories.unshift(coreCopy);
      if (psych.coreMemories.length > MAX_CORE_RING) {
        let evictIdx = psych.coreMemories.length - 1;
        let lowest = Infinity;
        for (let i = psych.coreMemories.length - 1; i >= 1; i--) {
          if (psych.coreMemories[i].intensity < lowest) {
            lowest = psych.coreMemories[i].intensity;
            evictIdx = i;
          }
        }
        psych.coreMemories.splice(evictIdx, 1);
      }
      promotedToCore = true;
      vectorNudged = vectorNudgeForCategory(coreCopy.category, coreCopy.valence);
      if (vectorNudged) {
        applyVectorShift(pawn, vectorNudged.axis, vectorNudged.delta);
      }
    }
  }

  return { entry, consolidated, promotedToCore, vectorNudged };
}

function mirrorPawnMemoryToRing(state: GameState, pawn: Pawn, mem: PawnMemory): void {
  const category = mapPawnMemoryKindToRingCategory(mem.kind);
  // Deduplicate repeated trauma by category so 5 witnessed deaths or insults fill 1 slot
  const isTraumaBatch = category === 'combat_loss' || category === 'grief' || category === 'scandal';
  const subjectKey = isTraumaBatch ? category : `${category}:${mem.otherId ?? mem.kind}`;
  const baseIntensity =
    mem.kind === 'wedding' || mem.kind === 'witnessed_death' || mem.kind === 'saved_life' || mem.kind === 'broken_promise'
      ? 85
      : mem.kind === 'raid_survived' || mem.kind === 'fought_together' || mem.kind === 'masterwork'
        ? 78
        : mem.kind === 'romance' || mem.kind === 'betrayal' || mem.kind === 'owed_life' || mem.kind === 'social_fight'
          ? 76
          : mem.kind === 'mentored'
            ? mem.moodDelta >= 5
              ? 75
              : 64
            : mem.kind === 'feast'
              ? Math.min(76, 36 + Math.abs(mem.moodDelta) * 5 + Math.abs(mem.opinionDelta))
              : Math.min(72, 24 + Math.abs(mem.moodDelta) * 3 + Math.abs(mem.opinionDelta));
  // Only mirror trauma batches or core-worthy life milestones into psych ring
  // (routine chats/feasts remain in pawn.memories without duplicating JSON into psych).
  if (!isTraumaBatch && baseIntensity < 75) {
    return;
  }
  const coreOnly = !isTraumaBatch && baseIntensity >= 75;
  recordRingMemory(state, pawn, {
    id: `r_${mem.id}`,
    category,
    subjectKey,
    intensity: baseIntensity,
    valence: clampNum(mem.moodDelta * 5 + mem.opinionDelta, -100, 100),
    summary: mem.summary,
    otherId: mem.otherId,
    otherName: mem.otherName,
    coreOnly,
  });
}

export function getMemoryRing(pawn: Pawn): {
  shortTerm: MemoryRingEntry[];
  core: MemoryRingEntry[];
} {
  const psych = peekPawnPsychology(pawn);
  return {
    shortTerm: psych.shortTermMemories,
    core: psych.coreMemories,
  };
}

function pickCopingMechanism(pawn: Pawn): CopingMechanismId {
  const vec = getPersonalityVectors(pawn);
  if (pawn.trait === 'Gourmand' || vec.greed >= 35) return 'comfort_eating';
  if (vec.sociability >= 35) return 'confiding';
  if (vec.curiosity >= 35) return 'journaling';
  if (vec.courage >= 35) return 'athletic_sparring';
  if (vec.sociability <= -30) return 'solitude_retreat';
  if (vec.zeal >= 35) return 'flagellant_grit';
  return 'revelry';
}

const STRESS_TRAIT_MUTATION_MAP: Record<
  string,
  { nextTrait: string; nextDesc: string; shiftAxis: PersonalityAxis; shiftDelta: number }
> = {
  Kind: {
    nextTrait: 'Hardened',
    nextDesc: 'Scarred by frontier strain; slower to trust, steadier under fire',
    shiftAxis: 'compassion',
    shiftDelta: -28,
  },
  Optimist: {
    nextTrait: 'Cynical',
    nextDesc: 'Skeptical of promises after breaking under pressure',
    shiftAxis: 'zeal',
    shiftDelta: -26,
  },
  Wimp: {
    nextTrait: 'Steadfast',
    nextDesc: 'Forged in crisis; refuses to break again',
    shiftAxis: 'courage',
    shiftDelta: 34,
  },
  Brave: {
    nextTrait: 'Reckless',
    nextDesc: 'Pushes headlong into danger after extreme stress',
    shiftAxis: 'courage',
    shiftDelta: 20,
  },
  Socialite: {
    nextTrait: 'Guarded',
    nextDesc: 'Keeps emotional distance after repeated strain',
    shiftAxis: 'sociability',
    shiftDelta: -30,
  },
  Loner: {
    nextTrait: 'Paranoid',
    nextDesc: 'Suspicious of whispers and motives',
    shiftAxis: 'honor',
    shiftDelta: -24,
  },
  Industrious: {
    nextTrait: 'Stoic',
    nextDesc: 'Works through exhaustion with quiet detachment',
    shiftAxis: 'sociability',
    shiftDelta: -20,
  },
};

/**
 * CK3 Stress 0..400 Transition Engine:
 * - 100: Coping Break (picks vector-aligned coping mechanism with real trade-off & relief)
 * - 200: Severe Crisis (focus collapse + mental break)
 * - 300: Trait Mutation + Rivalry Snap (mutates trait/vectors + permanent Core Memory)
 * - 400: Collapse (incapacitation/collapse + permanent Core Memory + catharsis recovery)
 */
export function applyPawnStress(
  state: GameState,
  pawn: Pawn,
  delta: number,
  reason: string,
  options?: { sourceActorId?: string; pushAlertFn?: PushAlertCallback }
): StressTransitionResult {
  const psych = getPawnPsychology(pawn);
  const previousStress = psych.stress;
  const previousLevel = getStressLevel(previousStress);

  // Mentor/Protege steady nerve reduces incoming combat/decision stress
  const combatMods = delta > 0 ? getCombatBondModifiers(state, pawn) : null;
  const adjustedDelta =
    delta > 0 && combatMods && combatMods.stressResistanceBonus > 0
      ? Math.round(delta * (1 - combatMods.stressResistanceBonus))
      : Math.round(delta);

  psych.stress = Math.round(clampNum(previousStress + adjustedDelta, 0, 400));
  psych.stressLevel = getStressLevel(psych.stress);

  let thresholdTriggered: StressThresholdKind = 'none';
  let copingMechanism: CopingMechanismId | undefined;
  let mutatedFromTrait: string | undefined;
  let mutatedToTrait: string | undefined;
  let rivalrySnapTargetId: string | undefined;
  let summary = `${pawn.name} stress ${adjustedDelta >= 0 ? '+' : ''}${adjustedDelta} (${psych.stress}/400): ${reason}`;

  // Handle highest crossed threshold when stress rises
  if (psych.stress >= 400 && previousLevel < 4) {
    thresholdTriggered = 'collapse';
    psych.lastBreakDay = state.day;
    psych.focus = Math.max(5, psych.focus - 40);
    pawn.rest = Math.max(10, pawn.rest - 28);
    pawn.mentalBreakType = 'hide_in_room';
    pawn.mentalBreakUntil = state.gameTime + 24;
    pawn.drafted = false;
    pawn.path = [];
    pawn.job = { type: 'wander_break', label: 'Stress Collapse (Recovering)' };
    setSpeechBubble(pawn, '💫', state.gameTime, 6, 'Collapsed...');

    recordRingMemory(state, pawn, {
      category: 'hardship',
      subjectKey: `collapse_${state.day}`,
      intensity: 95,
      valence: -85,
      summary: `Collapsed from overwhelming stress (400/400) on Day ${state.day}: ${reason}`,
      forceCore: true,
    });
    upsertThought(pawn, 'stress_collapse_catharsis', 'Recovered from stress collapse', 12, 240, state.gameTime);

    // Catharsis recovery so colonist isn't permanently soft-locked at 400
    psych.stress = 165;
    psych.stressLevel = getStressLevel(psych.stress);
    summary = `${pawn.name} suffered a full Stress Collapse (400) and withdrew to recover (${reason}).`;
    emitSocialAlert(state, options?.pushAlertFn, `Stress Collapse: ${pawn.name}`, summary, 'danger', pawn.x, pawn.y);
  } else if (psych.stress >= 300 && previousLevel < 3) {
    thresholdTriggered = 'trait_mutation';
    psych.lastBreakDay = state.day;
    psych.focus = Math.max(10, psych.focus - 26);

    const mutation = STRESS_TRAIT_MUTATION_MAP[pawn.trait] ?? {
      nextTrait: 'Hardened',
      nextDesc: 'Tempered and embittered by relentless frontier pressure',
      shiftAxis: 'compassion' as PersonalityAxis,
      shiftDelta: -22,
    };

    mutatedFromTrait = pawn.trait;
    mutatedToTrait = mutation.nextTrait;
    pawn.trait = mutation.nextTrait;
    pawn.traitDesc = mutation.nextDesc;
    if (!psych.mutatedTraits.includes(mutation.nextTrait)) {
      psych.mutatedTraits.push(mutation.nextTrait);
      if (psych.mutatedTraits.length > 4) psych.mutatedTraits.shift();
    }
    applyVectorShift(pawn, mutation.shiftAxis, mutation.shiftDelta);

    recordRingMemory(state, pawn, {
      category: 'trait_mutation',
      subjectKey: `mut_${mutation.nextTrait}`,
      intensity: 92,
      valence: -55,
      summary: `Broke past Stress 300 (${reason}) — changed from ${mutatedFromTrait} to ${mutatedToTrait}.`,
      forceCore: true,
    });

    // Rivalry snap: lash out at sourceActorId or lowest-opinion living colonist
    const candidates = state.pawns.filter(
      (o) => o.faction === 'colony' && !o.dead && o.id !== pawn.id
    );
    const snapTarget =
      (options?.sourceActorId
        ? candidates.find((c) => c.id === options.sourceActorId)
        : undefined) ??
      candidates.sort(
        (x, y) => getRelation(state, pawn.id, x.id).opinion - getRelation(state, pawn.id, y.id).opinion
      )[0];

    if (snapTarget) {
      rivalrySnapTargetId = snapTarget.id;
      adjustRelation(state, pawn.id, snapTarget.id, -24, true);
      evaluateBondArchetype(state, pawn, snapTarget);
      evaluateBondArchetype(state, snapTarget, pawn);
    }

    setSpeechBubble(pawn, '⚡', state.gameTime, 6, `${mutatedToTrait}!`);
    summary = `${pawn.name} crossed Stress 300: trait mutated (${mutatedFromTrait} -> ${mutatedToTrait})${snapTarget ? ` and snapped at ${snapTarget.name}` : ''}.`;
    emitSocialAlert(state, options?.pushAlertFn, `Trait Mutation: ${pawn.name}`, summary, 'danger', pawn.x, pawn.y);
  } else if (psych.stress >= 200 && previousLevel < 2) {
    thresholdTriggered = 'severe_crisis';
    psych.lastBreakDay = state.day;
    psych.focus = Math.max(12, psych.focus - 24);
    upsertThought(pawn, 'stress_level_2', 'Severe stress crisis', -10, 240, state.gameTime);

    recordRingMemory(state, pawn, {
      category: 'hardship',
      subjectKey: `crisis_${state.day}`,
      intensity: 68,
      valence: -60,
      summary: `Suffered a severe stress crisis (200+) on Day ${state.day}: ${reason}`,
    });

    if (isAtCamp(pawn) && !pawn.dead && !pawn.downed && !pawn.mentalBreakType) {
      triggerRichMentalBreak(
        state,
        pawn,
        upsertThought,
        options?.pushAlertFn ?? ((s, t, d, sev, fx, fy) => emitSocialAlert(s, undefined, t, d, sev, fx, fy))
      );
    }
    summary = `${pawn.name} entered a Severe Stress Crisis (200+) from ${reason}.`;
  } else if (psych.stress >= 100 && previousLevel < 1) {
    thresholdTriggered = 'coping_break';
    psych.lastBreakDay = state.day;
    copingMechanism = pickCopingMechanism(pawn);
    if (!psych.copingTraits.includes(copingMechanism)) {
      psych.copingTraits.push(copingMechanism);
      if (psych.copingTraits.length > 3) psych.copingTraits.shift();
    }

    // Apply coping mechanism trade-off & relief
    let relief = 24;
    if (copingMechanism === 'comfort_eating') {
      if (state.resources.meal > 0) {
        state.resources.meal = Math.max(0, state.resources.meal - 1);
        settleKitchen(state, 0, 1);
      }
      pawn.food = Math.min(100, pawn.food + 25);
      relief = 28;
    } else if (copingMechanism === 'confiding') {
      const friend = state.pawns.find(
        (o) => o.faction === 'colony' && !o.dead && o.id !== pawn.id && getRelation(state, pawn.id, o.id).opinion >= 0
      );
      if (friend) adjustRelation(state, pawn.id, friend.id, 8, true);
      relief = 26;
    } else if (copingMechanism === 'athletic_sparring') {
      pawn.rest = Math.max(15, pawn.rest - 12);
      relief = 28;
    } else if (copingMechanism === 'solitude_retreat') {
      pawn.social = Math.max(15, (pawn.social ?? 70) - 10);
      relief = 22;
    } else if (copingMechanism === 'flagellant_grit') {
      pawn.hp = Math.max(30, pawn.hp - 6);
      relief = 30;
    }

    psych.stress = Math.max(0, psych.stress - relief);
    psych.stressLevel = getStressLevel(psych.stress);
    upsertThought(pawn, `coping_${copingMechanism}`, `Coped via ${copingMechanism.replace(/_/g, ' ')}`, 4, 180, state.gameTime);
    recordRingMemory(state, pawn, {
      category: 'hardship',
      subjectKey: `coping_${copingMechanism}`,
      intensity: 48,
      valence: -20,
      summary: `Turned to ${copingMechanism.replace(/_/g, ' ')} at Stress 100 (${reason}).`,
    });
    setSpeechBubble(pawn, '😮‍💨', state.gameTime, 4.5, 'Need a breather.');
    summary = `${pawn.name} hit Stress 100 and adopted coping habit "${copingMechanism}" (-${relief} Stress).`;
  }

  return {
    pawnId: pawn.id,
    previousStress,
    stress: psych.stress,
    previousLevel,
    stressLevel: psych.stressLevel,
    thresholdTriggered,
    copingMechanism,
    mutatedFromTrait,
    mutatedToTrait,
    rivalrySnapTargetId,
    summary,
  };
}

/**
 * Norland Leader Hypocrisy Evaluation wired to CK3 8-Vector Psychology & Stress:
 * Records leader conduct in societyLegacy16, then weights citizen outrage & moral stress
 * directly by each citizen's deterministic 8-vector honor and compassion!
 */
export function judgeLeaderHypocrisy(
  state: GameState,
  leaderId: string,
  kind: LeaderConductKind,
  note: string,
  pushAlertFn?: PushAlertCallback
): LeaderHypocrisyJudgmentReport {
  const res = recordLeaderConduct(state, leaderId, kind, note);
  if (!res.ok || !res.report) {
    return { ok: false, reason: res.reason, citizenReactions: [] };
  }

  const citizenReactions: LeaderHypocrisyJudgmentReport['citizenReactions'] = [];
  const isHypocritical = kind !== 'shared_hardship' && kind !== 'kept_austerity';

  for (const j of res.report.judgments) {
    const citizen = state.pawns.find((p) => p.id === j.pawnId && !p.dead);
    if (!citizen) continue;
    const vec = getPersonalityVectors(citizen);
    let stressDelta = 0;

    if (isHypocritical && j.judgmentDelta < 0) {
      // High honor + high compassion colonists feel genuine moral stress over leader hypocrisy
      const moralSensitivity = Math.max(0, vec.honor * 0.2 + vec.compassion * 0.14 - Math.max(0, vec.greed) * 0.12);
      stressDelta = Math.round(clampNum(moralSensitivity, 0, 32));
      if (stressDelta >= 4) {
        applyPawnStress(state, citizen, stressDelta, `Leader hypocrisy: ${note}`, {
          sourceActorId: leaderId,
          pushAlertFn,
        });
      }
      recordRingMemory(state, citizen, {
        category: 'scandal',
        subjectKey: `hypocrisy_${leaderId}`,
        intensity: Math.min(82, 42 + Math.abs(j.judgmentDelta)),
        valence: Math.max(-80, j.judgmentDelta * 3),
        summary: `Judged leadership's hypocrisy (${note}).`,
        otherId: leaderId,
      });
    } else if (!isHypocritical && citizen.psych && citizen.psych.stress > 0) {
      stressDelta = -8;
      applyPawnStress(state, citizen, stressDelta, `Leader stood by their word: ${note}`);
    }

    citizenReactions.push({
      pawnId: citizen.id,
      pawnName: citizen.name,
      honor: vec.honor,
      compassion: vec.compassion,
      judgmentDelta: j.judgmentDelta,
      stressDelta,
      verdict: j.verdict,
    });
  }

  return {
    ok: true,
    authority: res.report,
    citizenReactions,
  };
}

/**
 * Exercises a secret hook and inflicts authentic CK3 stress & scandal memory on the target.
 */
export function exerciseSecretHook(
  state: GameState,
  hookId: string,
  action: HookActionKind,
  options?: { holderId?: string; pushAlertFn?: PushAlertCallback }
): HookUseResult {
  const res = useSecretHook(state, hookId, action, { holderId: options?.holderId });
  if (!res.ok || !res.hook) return res;

  const target = state.pawns.find((p) => p.id === res.hook!.targetId && !p.dead);
  if (target && res.targetStressDelta && res.targetStressDelta > 0) {
    applyPawnStress(state, target, res.targetStressDelta, res.outcome ?? 'Secret leverage used', {
      sourceActorId: res.hook.holderId,
      pushAlertFn: options?.pushAlertFn,
    });
    recordRingMemory(state, target, {
      category: 'scandal',
      subjectKey: `hook_${res.hook.secretId}`,
      intensity: res.hook.strength === 'strong' ? 78 : 56,
      valence: -65,
      summary: res.outcome ?? 'Pressured by a secret hook.',
      otherId: res.hook.holderId,
    });
  }
  return res;
}

export interface LivingStoriesBridge {
  stepDeferredIntents: (state: GameState) => unknown;
  stepStoryletDirector: (
    state: GameState,
    options?: { maxPerSeason?: number; minScore?: number; minCooldownDays?: number }
  ) => StoryletDirectorResult;
}

let registeredLivingStoriesBridge: LivingStoriesBridge | null = null;
const lastDailyDepthTickDay = new WeakMap<GameState, number>();
const lastBondEvolutionDay = new WeakMap<GameState, number>();

const MENTOR_SKILLS = [
  'construction',
  'cooking',
  'medical',
  'intellectual',
  'growing',
  'mining',
  'shooting',
  'melee',
] as const;

const SOCIAL_HEARTH_STRUCTURES = [
  'campfire',
  'table',
  'stove',
  'tavern_bar',
  'hearth_cafe',
  'game_hall',
] as const;

function hasCampHearthNear(state: GameState, x: number, y: number, radius = 6.5): boolean {
  const idx = getColonyIndex(state);
  for (const kind of SOCIAL_HEARTH_STRUCTURES) {
    const tiles = idx.structureTiles[kind];
    if (!tiles || tiles.length === 0) continue;
    for (const tile of tiles) {
      if (Math.hypot(tile.x + 0.5 - x, tile.y + 0.5 - y) <= radius) return true;
    }
  }
  return false;
}

function hasAnyCampHearth(state: GameState): boolean {
  const counts = getColonyIndex(state).structureCounts;
  return SOCIAL_HEARTH_STRUCTURES.some((k) => (counts[k] ?? 0) > 0);
}

/**
 * Strictly symmetric mentor/protege detection from genuine skill mastery gaps (diff >= 3, mentor >= 6).
 * Returns null if tied so argument order / roster order never alters results.
 */
function detectOrganicMentorPair(
  a: Pawn,
  b: Pawn
): { mentor: Pawn; protege: Pawn; skill: (typeof MENTOR_SKILLS)[number] } | null {
  if (!a.skills || !b.skills) return null;
  let bestSkill: (typeof MENTOR_SKILLS)[number] | null = null;
  let bestGap = 0;
  let mentorIsA = false;
  let tie = false;

  for (const skill of MENTOR_SKILLS) {
    const sa = a.skills[skill] ?? 0;
    const sb = b.skills[skill] ?? 0;
    const high = Math.max(sa, sb);
    const gap = Math.abs(sa - sb);
    if (high < 6 || gap < 3) continue;
    if (gap > bestGap) {
      bestGap = gap;
      bestSkill = skill;
      mentorIsA = sa > sb;
      tie = false;
    } else if (gap === bestGap && bestSkill !== null && mentorIsA !== (sa > sb)) {
      tie = true;
    }
  }
  if (!bestSkill || tie) return null;
  return mentorIsA
    ? { mentor: a, protege: b, skill: bestSkill }
    : { mentor: b, protege: a, skill: bestSkill };
}

function hasCoreSubject(pawn: Pawn, subjectKey: string): boolean {
  return peekPawnPsychology(pawn).coreMemories.some((m) => m.subjectKey === subjectKey);
}

/**
 * Zero-RNG, strictly symmetric milestone crystallization during friendly social chats.
 */
function crystallizeSocialChatMilestones(state: GameState, a: Pawn, b: Pawn): void {
  const ab = state.relationships?.[a.id]?.[b.id];
  const ba = state.relationships?.[b.id]?.[a.id];
  if (!ab || !ba) return;

  // 1. First shared tavern / hearthside evening Core Memory
  if (
    state.day >= 2 &&
    (state.hour >= 17 || state.hour < 6) &&
    ab.sharedEvents >= 2 &&
    (hasCampHearthNear(state, a.x, a.y, 6.5) || hasCampHearthNear(state, b.x, b.y, 6.5))
  ) {
    if (!hasCoreSubject(a, 'milestone_first_hearth_evening')) {
      recordRingMemory(state, a, {
        category: 'feast',
        subjectKey: 'milestone_first_hearth_evening',
        intensity: 76,
        valence: 62,
        summary: `Warm first hearth evening with ${b.name} (Day ${state.day}).`,
        otherId: b.id,
        otherName: b.name,
        coreOnly: true,
      });
    }
    if (!hasCoreSubject(b, 'milestone_first_hearth_evening')) {
      recordRingMemory(state, b, {
        category: 'feast',
        subjectKey: 'milestone_first_hearth_evening',
        intensity: 76,
        valence: 62,
        summary: `Warm first hearth evening with ${a.name} (Day ${state.day}).`,
        otherId: a.id,
        otherName: a.name,
        coreOnly: true,
      });
    }
  }

  // 2. Organic Mentor/Protege recognition from shared work skills (does not alter opinion or courtship!)
  if (
    ab.opinion >= 18 &&
    ba.opinion >= 18 &&
    ab.sharedEvents >= 2 &&
    ab.archetype !== 'lovers' &&
    ab.archetype !== 'sworn_rivals' &&
    ab.archetype !== 'blood_siblings'
  ) {
    const pair = detectOrganicMentorPair(a, b);
    if (
      pair &&
      !pair.protege.mentorId &&
      !pair.protege.origin?.mentorId &&
      pair.mentor.mentorId !== pair.protege.id
    ) {
      pair.protege.mentorId = pair.mentor.id;
      evaluateBondArchetype(state, a, b);
      evaluateBondArchetype(state, b, a);
    }
  }
}

/**
 * Crystallizes authentic life-milestone Core Memories strictly from real colony facts
 * (first enclosed shelter, first shared hearth evening, survived raid, craft mastery, healed ally).
 */
function crystallizeMilestoneCoreMemories(state: GameState, living: Pawn[]): void {
  const idx = getColonyIndex(state);
  const hasEnclosedRoom = idx.rooms.size >= 1;
  const hasEnclosedBed =
    hasEnclosedRoom &&
    (idx.structureTiles.bed?.some((t) => isTileIndoors(state, t.x, t.y)) ||
      idx.structureTiles.med_bed?.some((t) => isTileIndoors(state, t.x, t.y)));
  const hasHearth = hasAnyCampHearth(state);

  for (const p of living) {
    const ls = p.lifeStats;

    // 1. First enclosed shelter
    if (
      hasEnclosedRoom &&
      !hasCoreSubject(p, 'milestone_first_shelter') &&
      ((ls?.structuresBuilt ?? 0) >= 1 || (hasEnclosedBed && state.day >= 2))
    ) {
      recordRingMemory(state, p, {
        category: 'craft_triumph',
        subjectKey: 'milestone_first_shelter',
        intensity: 78,
        valence: 58,
        summary:
          (ls?.structuresBuilt ?? 0) >= 1
            ? `Raised first enclosed shelter (Day ${state.day}).`
            : `Settled behind first enclosed walls (Day ${state.day}).`,
        coreOnly: true,
      });
    }

    // 2. First shared tavern / hearth evening
    if (
      hasHearth &&
      living.length >= 2 &&
      state.day >= 3 &&
      !hasCoreSubject(p, 'milestone_first_hearth_evening')
    ) {
      let bestCompanion: Pawn | undefined;
      let bestScore = -Infinity;
      for (const other of living) {
        if (other.id === p.id) continue;
        const rel = getRelation(state, p.id, other.id);
        if (rel.opinion < 10 && rel.sharedEvents < 1) continue;
        const sc = rel.opinion + rel.sharedEvents * 4;
        if (sc > bestScore || (sc === bestScore && bestCompanion && other.id < bestCompanion.id)) {
          bestScore = sc;
          bestCompanion = other;
        }
      }
      if (bestCompanion) {
        recordRingMemory(state, p, {
          category: 'feast',
          subjectKey: 'milestone_first_hearth_evening',
          intensity: 76,
          valence: 60,
          summary: `Warm hearth evening with ${bestCompanion.name} (Day ${state.day}).`,
          otherId: bestCompanion.id,
          otherName: bestCompanion.name,
          coreOnly: true,
        });
      }
    }

    // 3. Survived first raid
    if (state.raidsDefeated >= 1 && !hasCoreSubject(p, 'milestone_first_raid')) {
      recordRingMemory(state, p, {
        category: 'combat_triumph',
        subjectKey: 'milestone_first_raid',
        intensity: 82,
        valence: 65,
        summary: `Survived first frontier raid (Day ${state.day}).`,
        coreOnly: true,
      });
    }

    // 4. Masterwork / frontier craft milestone (avoid duplicating an existing masterwork core memory)
    if (
      !hasCoreSubject(p, 'milestone_craft_pride') &&
      !hasCoreSubject(p, 'craft_triumph:masterwork')
    ) {
      const built = ls?.structuresBuilt ?? 0;
      const cooked = ls?.mealsCooked ?? 0;
      const harvested = ls?.cropsHarvested ?? 0;
      const researched = ls?.researchPoints ?? 0;
      const hasMasterworkMem = p.memories?.some((m) => m.kind === 'masterwork') ?? false;
      if (
        hasMasterworkMem ||
        Boolean(p.workGear) ||
        built >= 4 ||
        cooked >= 4 ||
        harvested >= 6 ||
        researched >= 35
      ) {
        const craftSummary = hasMasterworkMem
          ? `Finished a proud masterwork piece (Day ${state.day}).`
          : built >= 4
            ? `Built ${built} lasting structures (Day ${state.day}).`
            : cooked >= 4
              ? `Cooked ${cooked} hearty meals for camp (Day ${state.day}).`
              : researched >= 35
                ? `Completed ${Math.round(researched)} RP of frontier research (Day ${state.day}).`
                : harvested >= 6
                  ? `Brought in ${harvested} field harvests (Day ${state.day}).`
                  : `Fitted dependable frontier work gear (Day ${state.day}).`;
        recordRingMemory(state, p, {
          category: 'craft_triumph',
          subjectKey: 'milestone_craft_pride',
          intensity: 78,
          valence: 64,
          summary: craftSummary,
          coreOnly: true,
        });
      }
    }

    // 5. Healed or rescued an ally
    if (
      ((ls?.patientsTended ?? 0) >= 1 || (ls?.alliesRescued ?? 0) >= 1) &&
      !hasCoreSubject(p, 'milestone_healed_ally')
    ) {
      recordRingMemory(state, p, {
        category: 'rescue',
        subjectKey: 'milestone_healed_ally',
        intensity: 80,
        valence: 72,
        summary: `Tended a wounded comrade back to strength (Day ${state.day}).`,
        coreOnly: true,
      });
    }
  }
}

/**
 * Organic once-per-day Wildermyth bond progression during Days 2+ from shared camp life,
 * personality compatibility/friction, mentorship gaps, and shared survival.
 * Deterministic, sorted by pawn id, zero RNG, never downgrades existing bonds.
 */
function stepOrganicBondEvolution(state: GameState, living: Pawn[]): void {
  if (state.day < 2 || living.length < 2) return;
  if (lastBondEvolutionDay.get(state) === state.day) return;
  lastBondEvolutionDay.set(state, state.day);

  const hasSharedCampSpace = hasAnyCampHearth(state) || getColonyIndex(state).rooms.size >= 1;

  for (let i = 0; i < living.length; i++) {
    for (let j = i + 1; j < living.length; j++) {
      const a = living[i];
      const b = living[j];
      const ab = getRelation(state, a.id, b.id);
      const ba = getRelation(state, b.id, a.id);
      const compat = computePairCompatibility(a, b);
      const lockedRomanceOrEx =
        ab.status === 'lover' ||
        ab.status === 'spouse' ||
        ab.status === 'ex' ||
        ba.status === 'lover' ||
        ba.status === 'spouse' ||
        ba.status === 'ex';

      if (!lockedRomanceOrEx) {
        const mutualOpinion = Math.round((ab.opinion + ba.opinion) / 2);
        const harshClash =
          compat.compatibility <= -1.1 ||
          a.trait === 'Abrasive' ||
          b.trait === 'Abrasive' ||
          a.trait === 'Bloodlust' ||
          b.trait === 'Bloodlust';

        if (harshClash && mutualOpinion > -40) {
          const delta = -Math.min(8, Math.max(5, Math.round(5 * compat.fascination)));
          adjustRelation(state, a.id, b.id, delta, true);
        } else if (compat.compatibility >= 0.6 && mutualOpinion < 44) {
          const delta = Math.min(8, Math.max(5, Math.round(4.5 * compat.fascination)));
          adjustRelation(state, a.id, b.id, delta, true);
        } else if (hasSharedCampSpace && state.day >= 3 && mutualOpinion < 34 && mutualOpinion > -12) {
          adjustRelation(state, a.id, b.id, 4, true);
        }
      }

      const nextAb = state.relationships?.[a.id]?.[b.id];
      const nextBa = state.relationships?.[b.id]?.[a.id];
      const xpGain = Math.max(6, Math.round(9 * compat.fascination));
      if (nextAb) {
        nextAb.bondXp = Math.min(500, (nextAb.bondXp ?? 0) + xpGain);
        nextAb.fascination = compat.fascination;
      }
      if (nextBa) {
        nextBa.bondXp = Math.min(500, (nextBa.bondXp ?? 0) + xpGain);
        nextBa.fascination = compat.fascination;
      }

      const sumAB = evaluateBondArchetype(state, a, b);
      evaluateBondArchetype(state, b, a);

      // Organic Mentor/Protege emergence from real skill gap + growing trust
      const latestMutual = Math.round(((nextAb?.opinion ?? 0) + (nextBa?.opinion ?? 0)) / 2);
      if (
        latestMutual >= 16 &&
        sumAB.archetype !== 'lovers' &&
        sumAB.archetype !== 'sworn_rivals' &&
        sumAB.archetype !== 'blood_siblings'
      ) {
        const pair = detectOrganicMentorPair(a, b);
        if (
          pair &&
          !pair.protege.mentorId &&
          !pair.protege.origin?.mentorId &&
          pair.mentor.mentorId !== pair.protege.id
        ) {
          pair.protege.mentorId = pair.mentor.id;
          evaluateBondArchetype(state, a, b);
          evaluateBondArchetype(state, b, a);
          if (!hasCoreSubject(pair.protege, `mentorship:${pair.mentor.id}`)) {
            recordRingMemory(state, pair.protege, {
              category: 'mentorship',
              subjectKey: `mentorship:${pair.mentor.id}`,
              intensity: 75,
              valence: 58,
              summary: `Mentored in ${pair.skill} by ${pair.mentor.name} (Day ${state.day}).`,
              otherId: pair.mentor.id,
              otherName: pair.mentor.name,
              coreOnly: true,
            });
          }
        }
      }

      // Organic Blood Siblings after surviving a real raid together with strong camaraderie
      if (
        state.raidsDefeated >= 1 &&
        latestMutual >= 32 &&
        compat.compatibility >= 0.8 &&
        sumAB.archetype !== 'lovers' &&
        sumAB.archetype !== 'sworn_rivals' &&
        sumAB.archetype !== 'blood_siblings'
      ) {
        forgeBondArchetype(state, a, b, 'blood_siblings', 1);
      }
    }
  }
}

export function registerLivingStoriesBridge(bridge: LivingStoriesBridge): void {
  registeredLivingStoriesBridge = bridge;
}

/**
 * Unified hourly/periodic social depth tick wiring:
 * 1. DF Focus update + gentle ambient stress drift from Focus/Mood
 * 2. Organic Core Memory Ring crystallization & Wildermyth Bond evolution
 * 3. Norland witness-only secret & opinion gossip sweep
 * 4. LivingStories deferred favor intents & Wildermyth Storylet Director (1-2/season)
 */
export function stepSocialDepthTick(
  state: GameState,
  options?: { dtHours?: number; pushAlertFn?: PushAlertCallback; evaluateStorylets?: boolean }
): SocialDepthTickResult {
  const dtHours = options?.dtHours ?? 1;
  let focusUpdated = 0;
  let stressBreaks = 0;

  const living = state.pawns
    .filter((p) => p.faction === 'colony' && !p.dead && isAtCamp(p))
    .sort((a, b) => a.id.localeCompare(b.id));

  for (const p of living) {
    const focus = updatePawnFocus(p, dtHours);
    focusUpdated++;

    // Gentle ambient stress drift: very low focus + low mood raises stress; high mood & focus cools it
    const psych = getPawnPsychology(p);
    let drift = 0;
    if (focus < 28 && p.mood < 35) {
      drift = Math.round(4 * dtHours);
    } else if (focus >= 65 && p.mood >= 65 && psych.stress > 0) {
      drift = -Math.round(5 * dtHours);
    }
    if (drift !== 0) {
      const tr = applyPawnStress(state, p, drift, drift > 0 ? 'Prolonged strain & low focus' : 'Restful camp routine', {
        pushAlertFn: options?.pushAlertFn,
      });
      if (tr.thresholdTriggered !== 'none') stressBreaks++;
    }
  }

  // Organic Core Memories & Wildermyth Bond progression grounded in live colony facts
  if (living.length > 0) {
    crystallizeMilestoneCoreMemories(state, living);
    stepOrganicBondEvolution(state, living);
  }

  const gossip = stepSocietyAndSecrets(state);
  const hasStories16 = Boolean(state.campLife?.stories16);
  if (registeredLivingStoriesBridge && (hasStories16 || state.day >= 5)) {
    registeredLivingStoriesBridge.stepDeferredIntents(state);
  }
  const storylet: StoryletDirectorResult =
    options?.evaluateStorylets === false || !registeredLivingStoriesBridge
      ? {
          fired: false,
          reason: options?.evaluateStorylets === false ? 'skipped' : 'storylet_bridge_unregistered',
          seasonKey: `${state.year}:${state.season}`,
          seasonCount: 0,
          maxPerSeason: 2,
        }
      : registeredLivingStoriesBridge.stepStoryletDirector(state, { minCooldownDays: 4 });

  return {
    focusUpdated,
    stressBreaks,
    gossip,
    storylet,
  };
}

// ---------------------------------------------------------------------------
// Wave 22 — Purposeful Socialization: Eureka Breakthroughs,
// RimWorld-Style Colony Inspirations & Organic Innovation Pitches
// ---------------------------------------------------------------------------

export type ColonyInspirationKind =
  | 'creative_craft'
  | 'research_frenzy'
  | 'master_cook'
  | 'inspired_trade';

export interface PawnInspiration {
  kind: ColonyInspirationKind;
  label: string;
  detail: string;
  startedAt: number;
  expiresAt: number;
  inspiredById?: string;
  inspiredByName?: string;
}

interface PawnSocialInnovationMeta {
  lastEurekaAt?: number;
  lastInspirationAt?: number;
}

type PawnWithSocialInnovation = Pawn & {
  inspiration?: PawnInspiration;
  socialInnovation?: PawnSocialInnovationMeta;
};

export const COLONY_INSPIRATION_CATALOG: Record<
  ColonyInspirationKind,
  { label: string; detail: string }
> = {
  creative_craft: {
    label: 'Creative Craft',
    detail: 'Sharp focus for masterwork carpentry, tailoring, and forging.',
  },
  research_frenzy: {
    label: 'Research Frenzy',
    detail: 'Breakthrough clarity at the research bench.',
  },
  master_cook: {
    label: 'Master Cook',
    detail: 'Inspired hearthcraft for hearty, morale-lifting meals.',
  },
  inspired_trade: {
    label: 'Inspired Trade',
    detail: 'Persuasive frontier charm for caravan and guild negotiations.',
  },
};

export const EUREKA_COOLDOWN_SEC = SECONDS_PER_DAY;
export const INSPIRATION_DURATION_SEC = SECONDS_PER_DAY;
export const INSPIRATION_COOLDOWN_SEC = SECONDS_PER_DAY * 2;

export function getActiveInspiration(state: GameState, pawn: Pawn): PawnInspiration | null {
  const insp = (pawn as PawnWithSocialInnovation).inspiration;
  if (!insp) return null;
  if (typeof insp.expiresAt !== 'number' || insp.expiresAt <= state.gameTime) return null;
  return insp;
}

export function selectInspirationKind(pawn: Pawn): ColonyInspirationKind {
  const s = pawn.skills;
  const craftScore = Math.max(s.construction, s.mining) + (pawn.roles.builder || pawn.roles.miner ? 2 : 0);
  const researchScore = s.intellectual + (pawn.roles.researcher ? 2 : 0);
  const cookScore = s.cooking + (pawn.roles.cook ? 2 : 0);
  const tradeScore =
    (pawn.origin?.socialSkill ?? 2) * 2 +
    (pawn.trait === 'Socialite' || pawn.trait === 'Kind' ? 4 : 0);

  if (researchScore >= craftScore && researchScore >= cookScore && researchScore >= tradeScore) {
    return 'research_frenzy';
  }
  if (cookScore >= craftScore && cookScore >= tradeScore) {
    return 'master_cook';
  }
  if (craftScore >= tradeScore) {
    return 'creative_craft';
  }
  return 'inspired_trade';
}

type SpecialistCraft = 'farmer' | 'builder' | 'smith' | 'doctor' | 'cook';

function detectSpecialistCraft(pawn: Pawn): { craft: SpecialistCraft; skill: number } | null {
  const all: Array<{ craft: SpecialistCraft; skill: number; enabled: boolean }> = [
    { craft: 'farmer', skill: pawn.skills.growing, enabled: Boolean(pawn.roles.grower) || pawn.skills.growing >= 3 },
    { craft: 'builder', skill: pawn.skills.construction, enabled: Boolean(pawn.roles.builder) || pawn.skills.construction >= 3 },
    { craft: 'smith', skill: pawn.skills.mining, enabled: Boolean(pawn.roles.miner) || pawn.skills.mining >= 3 },
    { craft: 'doctor', skill: pawn.skills.medical, enabled: Boolean(pawn.roles.doctor) || pawn.skills.medical >= 3 },
    { craft: 'cook', skill: pawn.skills.cooking, enabled: Boolean(pawn.roles.cook) || pawn.skills.cooking >= 3 },
  ];
  const candidates = all.filter(c => c.enabled);

  if (!candidates.length) return null;
  candidates.sort((x, y) => y.skill - x.skill);
  return { craft: candidates[0].craft, skill: candidates[0].skill };
}

function isThinkerForEureka(pawn: Pawn): boolean {
  return pawn.skills.intellectual >= 3 || Boolean(pawn.roles.researcher);
}

function isOnEurekaCooldown(state: GameState, pawn: Pawn): boolean {
  const lastAt = (pawn as PawnWithSocialInnovation).socialInnovation?.lastEurekaAt;
  return typeof lastAt === 'number' && state.gameTime - lastAt < EUREKA_COOLDOWN_SEC;
}

function buildEurekaLine(craft: SpecialistCraft, techId: TechId, techName: string, gain: number): string {
  if (techId === 'weaving' || craft === 'builder') {
    return `Wait — what if we gear the loom with tempered shafts? +${gain} Research!`;
  }
  if (craft === 'farmer' || techId === 'horticulture' || techId === 'irrigation') {
    return `Wait — what if we terrace the seedbeds along the slope? +${gain} Research!`;
  }
  if (craft === 'doctor' || techId === 'medicine_craft' || techId === 'herbalism') {
    return `Wait — what if we distill yarrow over clean steam? +${gain} Research!`;
  }
  if (craft === 'cook' || techId === 'milling') {
    return `Wait — what if we baffle the hearth flue for even heat? +${gain} Research!`;
  }
  if (craft === 'smith' || techId === 'metallurgy' || techId === 'armory' || techId === 'stonecutting') {
    return `Wait — what if we double-quench the alloy frame? +${gain} Research!`;
  }
  return `Wait — what if we apply field notes to ${techName}? +${gain} Research!`;
}

function maybeTriggerEurekaBreakthrough(state: GameState, a: Pawn, b: Pawn): string | undefined {
  const activeTech = state.research?.activeTech;
  if (!activeTech || state.research.unlocked[activeTech]) return undefined;
  const techDef = TECH_TREE.find(t => t.id === activeTech);
  if (!techDef) return undefined;
  if (techDef.requires && !techDef.requires.every(req => state.research.unlocked[req])) {
    return undefined;
  }

  let thinker: Pawn | undefined;
  let specialist: Pawn | undefined;
  let specInfo: { craft: SpecialistCraft; skill: number } | null = null;

  if (isThinkerForEureka(a) && !isOnEurekaCooldown(state, a)) {
    const partnerSpec = detectSpecialistCraft(b);
    if (partnerSpec) {
      thinker = a;
      specialist = b;
      specInfo = partnerSpec;
    }
  }
  if (!thinker && isThinkerForEureka(b) && !isOnEurekaCooldown(state, b)) {
    const partnerSpec = detectSpecialistCraft(a);
    if (partnerSpec) {
      thinker = b;
      specialist = a;
      specInfo = partnerSpec;
    }
  }
  if (!thinker || !specialist || !specInfo) return undefined;

  const curProgress = state.research.progress[activeTech] ?? 0;
  if (curProgress >= techDef.cost) return undefined;

  // Deterministic bounded +3..+6 research progress, strictly zero free physical resources
  const synergy = Math.floor((thinker.skills.intellectual + specInfo.skill) / 5);
  const rawGain = Math.max(3, Math.min(6, 3 + synergy));
  const nextProgress = Math.min(techDef.cost, curProgress + rawGain);
  const actualGain = Math.max(1, Math.round((nextProgress - curProgress) * 10) / 10);
  state.research.progress[activeTech] = nextProgress;
  if (thinker.lifeStats) {
    thinker.lifeStats.researchPoints += actualGain;
  }

  const holder = thinker as PawnWithSocialInnovation;
  holder.socialInnovation = {
    ...(holder.socialInnovation ?? {}),
    lastEurekaAt: state.gameTime,
  };

  const bubbleText = buildEurekaLine(specInfo.craft, activeTech, techDef.name, Math.round(actualGain));
  setSpeechBubble(thinker, '💡', state.gameTime, 5.2, bubbleText);
  state.floatingTexts.push({
    x: thinker.x,
    y: thinker.y - 0.85,
    text: `💡 +${Math.round(actualGain)} ${techDef.name}`,
    color: '#fde047',
    life: 2.2,
    maxLife: 2.2,
  });

  if (handsFreeActive(state)) {
    emitLiving(state, {
      kind: 'fact',
      action: 'eureka',
      plan: 'research-' + activeTech,
      actor: thinker.id,
      other: specialist.id,
      knownBy: [thinker.id, specialist.id],
      text: `${thinker.name} and ${specialist.name} sparked a ${techDef.name} breakthrough (+${Math.round(actualGain)} Research).`,
      x: Math.floor(thinker.x),
      y: Math.floor(thinker.y),
    });
  }

  return thinker.id;
}

function canReceiveInspiration(state: GameState, pawn: Pawn): boolean {
  if (getActiveInspiration(state, pawn)) return false;
  const lastAt = (pawn as PawnWithSocialInnovation).socialInnovation?.lastInspirationAt;
  if (typeof lastAt === 'number' && state.gameTime - lastAt < INSPIRATION_COOLDOWN_SEC) {
    return false;
  }
  return true;
}

function maybeTriggerColonyInspiration(
  state: GameState,
  a: Pawn,
  b: Pawn,
  preOpinionAB: number,
  preOpinionBA: number,
  addThoughtFn: (p: Pawn, id: string, label: string, delta: number, dur: number, now: number) => void,
  eurekaWinnerId: string | undefined,
): string | undefined {
  if (a.mood < 68 || b.mood < 68) return undefined;
  const warmOpinion =
    Math.max(preOpinionAB, preOpinionBA) >= 15 && Math.min(preOpinionAB, preOpinionBA) >= 0;
  if (!warmOpinion) return undefined;

  let recipient: Pawn | undefined;
  let partner: Pawn | undefined;
  if (canReceiveInspiration(state, a)) {
    recipient = a;
    partner = b;
  } else if (canReceiveInspiration(state, b)) {
    recipient = b;
    partner = a;
  }
  if (!recipient || !partner) return undefined;

  const kind = selectInspirationKind(recipient);
  const meta = COLONY_INSPIRATION_CATALOG[kind];
  const inspiration: PawnInspiration = {
    kind,
    label: meta.label,
    detail: meta.detail,
    startedAt: state.gameTime,
    expiresAt: state.gameTime + INSPIRATION_DURATION_SEC,
    inspiredById: partner.id,
    inspiredByName: partner.name,
  };

  const holder = recipient as PawnWithSocialInnovation;
  holder.inspiration = inspiration;
  holder.socialInnovation = {
    ...(holder.socialInnovation ?? {}),
    lastInspirationAt: state.gameTime,
  };

  addThoughtFn(
    recipient,
    `inspired_${kind}`,
    `Inspired: ${meta.label}`,
    6,
    INSPIRATION_DURATION_SEC,
    state.gameTime,
  );
  addPawnMemory(state, recipient, {
    kind: 'chat',
    otherId: partner.id,
    otherName: partner.name,
    moodDelta: 6,
    opinionDelta: 0,
    durationSec: INSPIRATION_DURATION_SEC * 2,
    summary: `Gained ${meta.label} inspiration chatting with ${partner.name} on Day ${state.day}.`,
  });

  if (eurekaWinnerId !== recipient.id) {
    setSpeechBubble(recipient, '✨', state.gameTime, 5.0, `Inspired: ${meta.label}!`);
  }

  if (handsFreeActive(state)) {
    emitLiving(state, {
      kind: 'fact',
      action: 'inspiration',
      plan: 'inspiration-' + kind,
      actor: recipient.id,
      other: partner.id,
      knownBy: [recipient.id, partner.id],
      text: `${recipient.name} gained ${meta.label} inspiration while talking with ${partner.name}.`,
      x: Math.floor(recipient.x),
      y: Math.floor(recipient.y),
    });
  }

  return recipient.id;
}

export type InnovationPitchCategory =
  | 'kitchen'
  | 'wardrobe'
  | 'armory'
  | 'farming'
  | 'medical'
  | 'research'
  | 'shelter';

export interface ColonyInnovationPitch {
  category: InnovationPitchCategory;
  bottleneck: string;
  pitch: string;
  suggestedTech?: TechId;
  urgency: number;
}

/**
 * Pure, strictly read-only evaluator that surfaces concrete colony bottleneck ideas
 * for evening hearth talks and Leader LLM telemetry (zero mutations, zero RNG, zero PII).
 */
export function evaluateColonyInnovationPitch(
  state: GameState,
  speaker: Pawn,
  listener?: Pawn,
): ColonyInnovationPitch | null {
  const crew = state.pawns.filter(p => p.faction === 'colony' && !p.dead && isAtCamp(p));
  const crewCount = Math.max(1, crew.length);
  const idx = getColonyIndex(state);
  const counts = idx.structureCounts;

  const stoves = counts.stove ?? 0;
  const growTiles = idx.growTiles.length;
  const shelfCoats = state.wardrobe?.shelf?.length ?? 0;
  const coatless = crew.filter(p => !p.worn || p.worn.condition <= 0).length;
  const uncoatedNeed = Math.max(0, coatless - shelfCoats);
  const coldContext =
    state.biome === 'tundra' ||
    state.season === 'winter' ||
    state.season === 'autumn' ||
    state.weather?.type === 'cold_snap';

  const unarmed = crew.filter(p => !p.weapon || p.weapon === 'fists').length;
  const stashWeapons = Object.values(state.weaponStash ?? {}).reduce(
    (sum, n) => sum + (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0),
    0,
  );
  const wounded = crew.filter(p => p.hp < p.maxHp * 0.85 || p.bleeding > 0 || Boolean(p.illness)).length;
  const medicine = Math.max(0, state.resources.medicine ?? 0);
  const meals = Math.max(0, state.resources.meal ?? 0);
  const researchBenches = counts.research_bench ?? 0;
  const bedGap = Math.max(0, crewCount - idx.shelteredBeds);

  const candidates: ColonyInnovationPitch[] = [];

  // 1. Kitchen / stove bottleneck
  if (crewCount >= 6 && stoves === 1) {
    candidates.push({
      category: 'kitchen',
      bottleneck: 'kitchen_capacity',
      pitch: `We need a 2nd stove for ${crewCount} mouths.`,
      suggestedTech: state.research?.unlocked?.electricity ? undefined : 'electricity',
      urgency: 82 + (meals < crewCount * 2 ? 12 : 0),
    });
  } else if (crewCount >= 5 && stoves === 0) {
    candidates.push({
      category: 'kitchen',
      bottleneck: 'no_stove',
      pitch: `Let's build a proper stove for ${crewCount} mouths.`,
      suggestedTech: state.research?.unlocked?.electricity ? undefined : 'electricity',
      urgency: 80 + (meals < crewCount * 2 ? 12 : 0),
    });
  }

  // 2. Winter coats / indoor rack wardrobe bottleneck
  if (coldContext && uncoatedNeed > 0) {
    candidates.push({
      category: 'wardrobe',
      bottleneck: 'winter_coats',
      pitch: `Let's sew spare winter coats for the indoor rack.`,
      suggestedTech: state.research?.unlocked?.weaving ? undefined : 'weaving',
      urgency: 78 + Math.min(18, uncoatedNeed * 4) + (state.biome === 'tundra' || state.season === 'winter' ? 8 : 0),
    });
  }

  // 3. Armory / weapons bottleneck
  if (unarmed > 0) {
    candidates.push({
      category: 'armory',
      bottleneck: 'armory_weapons',
      pitch: `Time to forge bows for the armory (${unarmed} unarmed).`,
      suggestedTech: state.research?.unlocked?.armory ? undefined : 'armory',
      urgency: 79 + Math.min(16, unarmed * 5),
    });
  } else if (stashWeapons === 0 && ((state.raidsDefeated ?? 0) > 0 || (state.resources.steel ?? 0) >= 60)) {
    candidates.push({
      category: 'armory',
      bottleneck: 'armory_reserve',
      pitch: `Time to forge spare bows for the armory.`,
      suggestedTech: state.research?.unlocked?.armory ? undefined : 'armory',
      urgency: 66 + ((state.raidsDefeated ?? 0) > 0 ? 10 : 0),
    });
  }

  // 4. Medical / herbalism bottleneck
  if (wounded > 0 || medicine < crewCount + 2) {
    candidates.push({
      category: 'medical',
      bottleneck: 'low_medicine',
      pitch: `Medicine is down to ${medicine} — let's prepare herbal remedies.`,
      suggestedTech: state.research?.unlocked?.medicine_craft
        ? state.research?.unlocked?.herbalism
          ? undefined
          : 'herbalism'
        : 'medicine_craft',
      urgency: 76 + (wounded > 0 ? 14 : 0) + (medicine <= 2 ? 8 : 0),
    });
  }

  // 5. Farming / food field bottleneck
  if (growTiles < crewCount * 2 || meals < crewCount * 2) {
    candidates.push({
      category: 'farming',
      bottleneck: 'food_fields',
      pitch: `Only ${growTiles} grow tiles for ${crewCount} mouths — let's expand our fields.`,
      suggestedTech: state.research?.unlocked?.horticulture ? 'irrigation' : 'horticulture',
      urgency: 70 + (meals < crewCount * 2 ? 16 : 0),
    });
  }

  // 6. Shelter / beds bottleneck
  if (bedGap > 0) {
    candidates.push({
      category: 'shelter',
      bottleneck: 'shelter_beds',
      pitch: `We still need ${bedGap} sheltered beds before the next storm.`,
      urgency: 68 + Math.min(16, bedGap * 5),
    });
  }

  // 7. Research desk bottleneck
  if (researchBenches === 0) {
    candidates.push({
      category: 'research',
      bottleneck: 'no_research_bench',
      pitch: `Let's set up a research desk so our ideas turn into real tech.`,
      suggestedTech: state.research?.unlocked?.electricity ? undefined : 'electricity',
      urgency: 62,
    });
  }

  if (!candidates.length) return null;

  const affinityBonus = (cat: InnovationPitchCategory): number => {
    const checkPawn = (p?: Pawn) => {
      if (!p) return 0;
      if (cat === 'kitchen' && (p.roles.cook || p.skills.cooking >= 5)) return 4;
      if (cat === 'farming' && (p.roles.grower || p.skills.growing >= 5)) return 4;
      if (cat === 'medical' && (p.roles.doctor || p.skills.medical >= 5)) return 4;
      if (cat === 'armory' && (p.roles.miner || p.skills.shooting >= 5 || p.skills.melee >= 5)) return 4;
      if (cat === 'research' && (p.roles.researcher || p.skills.intellectual >= 5)) return 4;
      if ((cat === 'wardrobe' || cat === 'shelter') && (p.roles.builder || p.skills.construction >= 5)) return 3;
      return 0;
    };
    return checkPawn(speaker) + Math.floor(checkPawn(listener) / 2);
  };

  candidates.sort(
    (x, y) =>
      y.urgency + affinityBonus(y.category) - (x.urgency + affinityBonus(x.category)) ||
      y.urgency - x.urgency ||
      x.bottleneck.localeCompare(y.bottleneck),
  );
  return candidates[0];
}
