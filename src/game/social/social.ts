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
  Tile,
  WorldNode,
} from '../types';
import { getColonyIndex, isTileIndoors, markGridDirty } from '../colonyIndex';
import { STRUCTURES } from '../constants';
import { isAtCamp } from '../character/journey';
import { findPath, isTileWalkable } from '../pathfinding';
import { sound } from '../sound';
import { canConverse, courtshipStep, endRelationship } from './bonds';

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
      `${b.name} learned that ${a.name} is a "${a.secretTrait.label}" during campfire chatter!`,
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

  // Negative clash check (Abrasive, rivals, or stressed)
  const negativeChance =
    (a.trait === 'Abrasive' ? 0.34 : 0.06) +
    (edgeAB.opinion < -20 ? 0.25 : 0) +
    (a.mood < 35 ? 0.18 : 0) -
    (a.trait === 'Kind' || b.trait === 'Kind' ? 0.25 : 0);

  if (simulationRandom() < Math.max(0, negativeChance)) {
    // Insult or non-lethal Social Fight!
    adjustRelation(state, a.id, b.id, -10);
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
    setSpeechBubble(a, '💛', state.gameTime, 4.5, 'I’m here.');
    setSpeechBubble(b, '💛', state.gameTime, 4.5);
    addThoughtFn(b, 'comforted', `Comforted by ${a.name}`, 8, 120, state.gameTime);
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

  // Normal friendly chat
  adjustRelation(state, a.id, b.id, boost, true);
  const chatIcons = ['💬', '😄', '☕', '🤝'];
  const ic = chatIcons[Math.floor(simulationRandom() * chatIcons.length)];
  setSpeechBubble(a, ic, state.gameTime, 4.0);
  setSpeechBubble(b, '😄', state.gameTime, 4.0);
  addThoughtFn(a, 'good_chat', `Nice chat with ${b.name}`, 4, 90, state.gameTime);
  addThoughtFn(b, 'good_chat', `Nice chat with ${a.name}`, 4, 90, state.gameTime);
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



