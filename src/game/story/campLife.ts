import { packMeal, exposedToMeal, type Batch } from '../world/pantryCare';
import { announce, type NewsCategory } from '../world/campNews';
import { recipes, servingIndex, type Dish } from '../recipes';
import { handsFreeActive, emitLiving } from '../ai/living';
import { SECONDS_PER_DAY, STRUCTURES } from '../constants';
import { getColonyIndex, markGridDirty } from '../colonyIndex';
import { findPath, isTileWalkable } from '../pathfinding';
import { addPawnMemory, adjustRelation, getRelation, setSpeechBubble } from '../social/social';
import { availableForAssignment, isAtCamp } from '../character/journey';
import { planRest } from '../character/rest';
import { applyToolBatch, addAlert, hasLineOfSight } from '../engine';
import { diningSpots, findSites, validSite } from '../ai/projectSites';
import type { GameState, Pawn, Tile } from '../types';

export type Point = { x: number; y: number };
export type Serving = 'give' | 'split' | 'watch';
export type SocialBeatTopic =
  | 'remembering'
  | 'ambition_friction'
  | 'mentorship_milestone'
  | 'gratitude_debt'
  | 'rivalry_debate'
  | 'leadership_succession'
  | 'craft_pride'
  | 'shared_meal'
  | 'early_bond_action';

export interface SocialBeatRecord {
  id: string;
  topic: SocialBeatTopic;
  newsCategory: NewsCategory;
  sim: number;
  day: number;
  hour: number;
  actorId: string;
  otherId?: string;
  title: string;
  text: string;
  evidence: string;
  actionEffect?: string;
  dedupeKey: string;
}

export interface EarlyBondOutcome {
  factId: string;
  sim: number;
  day: number;
  actorId: string;
  beneficiaryId: string;
  bondBasis: string;
  actionChanged: string;
  restTransferred: number;
  opinionDelta: number;
}

export interface SocialFeedState {
  nextCheck: number;
  lastTopic?: SocialBeatTopic;
  lastTopicAt: Partial<Record<SocialBeatTopic, number>>;
  lastRememberingAt?: number;
  rememberingSubjects: Record<string, number>;
  supperMemoryAt?: Record<string, number>;
  earlyBond?: EarlyBondOutcome;
  recentBeats: SocialBeatRecord[];
}

export type MealArc = {
  id: string;
  cook: string;
  patient: string;
  guard: string;
  hearth: Point;
  wall?: Point;
  stage: 'cooking' | 'decide' | 'deliver' | 'recover' | 'promise' | 'work' | 'complete' | 'released';
  choice?: Serving;
  servingDecision?: string;
  started: number;
  asked?: number;
  served?: number;
  recoverAt?: number;
  owner?: string;
  successor?: string;
  next?: number;
  hidden?: boolean;
  reason?: string;
  site?: Point;
  // A table ordered by another plan keeps its existing invoice and builder.
  tableReceipt?: string;
  work?: 'table' | 'wall' | 'shift' | 'scout' | 'meal';
  relieved?: string[];
  completed?: number;
  watchBonus?: boolean;
  witnessIds?: string[];
  retryAt?: number;
};
export type LifeFact = {
  id: string;
  cause?: string;
  when: number;
  day: number;
  hour: number;
  at: Point;
  actor: string;
  recipients: string[];
  witnesses: string[];
  outcome: string;
  restTransfer?: number;
  items?: Partial<Record<'meal' | 'raw_food' | 'wood', number>>;
};
export type CampLife = {
  version: 1;
  meals: { cook: string; id: string; at: Point; when: number; dish?:Dish; batch?: Batch }[];
  facts: LifeFact[];
  serial: number;
  recipeCount?: number;
  // Persistent receipts outlive the rolling feed of routine cooking and eating.
  favors?: Partial<Record<'hearth' | 'table' | 'return', LifeFact>>;
  arc?: MealArc;
  socialFeed?: SocialFeedState;
  familyLedger?: import('../social/familyGenerations').FamilyLedger;
  stories16?: import('../social/livingStories16').LivingStoriesState;
};

const person = (s: GameState, id?: string) => s.pawns.find((c) => c.id === id);
const point = (p: Point) => ({ x: Math.floor(p.x), y: Math.floor(p.y) });
const tile = (s: GameState, p: Point) => s.tiles[p.y]?.[p.x];
const camp = (s: GameState) => (s.campLife ??= { version: 1, meals: [], facts: [], serial: 0 } as CampLife);
const alert = (s: GameState, title: string, message: string, p: Point) =>
  addAlert(s, title, message, 'info', Math.floor(p.x), Math.floor(p.y));
const danger = (s: GameState) =>
  s.pawns.some(
    (c) =>
      !c.dead &&
      ((c.faction === 'colony' && c.downed) ||
        ((c.faction === 'raider' || c.faction === 'animal') && !c.downed && !c.fleeing))
  ) || getColonyIndex(s).fireTiles.length > 0;
const canMeet = (s: GameState, p: Pawn) =>
  availableForAssignment(s, p) &&
  !p.drafted &&
  !p.carrying &&
  p.mentalBreakUntil <= s.gameTime &&
  p.food > 10 &&
  p.bleeding <= 0 &&
  !['attack', 'tend', 'rescue', 'firefight', 'sleep'].includes(p.job.type);
const close = (s: GameState, a: Pawn, b: Pawn) => {
  const x = point(a),
    y = point(b);
  if (Math.max(Math.abs(x.x - y.x), Math.abs(x.y - y.y)) > 1) return false;
  return (
    x.x === y.x || x.y === y.y || (isTileWalkable(s.tiles[x.y][y.x]) && isTileWalkable(s.tiles[y.y][x.x]))
  );
};

function fact(
  s: GameState,
  id: string,
  actor: Pawn,
  recipients: Pawn[],
  outcome: string,
  items?: LifeFact['items'],
  cause?: string,
  at = point(actor)
) {
  const life = camp(s);
  if (life.facts.some((f) => f.id === id)) return;
  const witnesses = s.pawns
    .filter(
      (p) =>
        p.faction === 'colony' &&
        !p.dead &&
        !p.downed &&
        !p.awayOnExpeditionId &&
        p.job.type !== 'sleep' &&
        p !== actor &&
        !recipients.includes(p) &&
        close(s, actor, p)
    )
    .map((p) => p.id);
  const event: LifeFact = {
    id,
    cause,
    when: s.gameTime,
    day: s.day,
    hour: s.hour,
    at,
    actor: actor.id,
    recipients: recipients.map((p) => p.id),
    witnesses,
    outcome,
    items,
  };
  life.facts.unshift(event);
  if (life.facts.length > 48) {
    let index = life.facts.length - 1;
    while (index >= 0 && !['cooked', 'ate'].includes(life.facts[index].outcome)) index--;
    life.facts.splice(index < 0 ? life.facts.length - 1 : index, 1);
  }
  return event;
}

export function remember(s: GameState, actor: Pawn, other: Pawn, id: string, text: string, opinion: number) {
  if (actor.id === other.id || actor.memories?.some((m) => m.eventId === id)) return;
  if (id.startsWith('life-cook-') && id.endsWith('-ate') && text.endsWith('made my supper.')) {
    const feed = ensureSocialFeed(s);
    const key = `${actor.id}:${other.id}`;
    const last = feed.supperMemoryAt?.[key];
    if (last !== undefined && s.gameTime - last < SECONDS_PER_DAY) return;
    (feed.supperMemoryAt ??= {})[key] = s.gameTime;
  }
  addPawnMemory(s, actor, {
    eventId: id,
    kind: 'reciprocity',
    otherId: other.id,
    otherName: other.name,
    summary: text,
    moodDelta: Math.sign(opinion) * 2,
    opinionDelta: opinion,
    place: s.colonyName,
    durationSec: 30 * SECONDS_PER_DAY,
  });
}

export function refreshMemoryNames(s: GameState) {
  // Memories retain an ID. Refresh display labels only where the stored otherId matches.
  const byId = new Map(s.pawns.map((c) => [c.id, c.name]));
  for (const p of s.pawns)
    for (const m of p.memories ?? []) {
      const name = m.otherId && byId.get(m.otherId);
      if (!name || !m.otherName || m.otherName === name || typeof m.summary !== 'string') continue;
      if (m.eventId?.startsWith('life-') || m.eventId?.startsWith('river-')) {
        m.summary = m.summary.replaceAll(m.otherName, () => name);
        m.otherName = name;
      }
    }
}

export function prepareLastMeal(s: GameState) {
  const crew = s.pawns.filter((p) => p.faction === 'colony');
  const cook = crew.find((p) => p.origin?.profession === 'chef' && p.origin.mentorId);
  const patient = crew.find((p) => p.id === cook?.origin?.mentorId && p !== cook);
  const guard = crew.find((p) => p !== cook && p !== patient);
  const fire = getColonyIndex(s).structureTiles.campfire?.[0];
  if (!fire || !cook || !patient || !guard || crew.length !== 3)
    throw Error('Select a chef and a different mentor.');
  const life = camp(s);
  // A damaged piece of the landing site's perimeter. It can still be dismantled or fixed by hand.
  const wall =
    findSites(s, 'desk', 8).find((pt) => Math.hypot(pt.x - fire.x, pt.y - fire.y) >= 3) ??
    findSites(s, 'desk', 8)[0];
  if (wall) {
    const maxHp = STRUCTURES.wood_wall.maxHp;
    tile(s, wall).structure = { type: 'wood_wall', hp: Math.ceil(maxHp * 0.3), maxHp };
    markGridDirty(s);
  }
  life.arc = {
    id: 'life-' + ++life.serial,
    cook: cook.id,
    patient: patient.id,
    guard: guard.id,
    hearth: point(fire),
    stage: 'cooking',
    started: s.gameTime,
    wall,
  };
  patient.hp = Math.ceil(0.88 * patient.maxHp);
  patient.food = 32;
  patient.rest = 45;
  guard.food = 42;
  cook.rest = Math.min(cook.rest, 62);
  cook.roles.cook = true;
  if (cook.priorities) cook.priorities.cook = 1;
  cook.path = findPath(s, cook.x, cook.y, fire.x, fire.y, { faction: 'colony', adjacentOk: true });
  cook.job = {
    type: 'cook',
    targetX: fire.x,
    targetY: fire.y,
    progress: 0,
    progressMax: 2.8,
    label: 'Cooking the last meal',
  };
  guard.job.label = 'Taking first watch';
  patient.job.label = 'Resting after the crash';
  remember(
    s,
    cook,
    patient,
    life.arc.id + '-mentor',
    patient.name + ' taught me to cook before we landed.',
    8
  );
  remember(s, patient, cook, life.arc.id + '-mentor', 'I taught ' + cook.name + ' to cook.', 6);
  alert(s, 'A hard landing', patient.name + ' is hurt. ' + guard.name + ' has the first watch.', patient);
}

export function mealHeld(s: GameState) {
  const a = s.campLife?.arc;
  return a && (a.stage === 'decide' || a.stage === 'deliver') ? 1 : 0;
}

export function awaitingSupper(s: GameState, p: Pawn) {
  const a = s.campLife?.arc;
  if (
    a?.stage === 'work' &&
    ['shift', 'meal'].includes(a.work ?? '') &&
    s.gameTime - a.started < 14 &&
    p.food > 18 &&
    !danger(s) &&
    (p.id === a.cook ||
      ((p.id === a.owner || (a.work === 'shift' && p.id === a.guard)) && !a.relieved?.includes(p.id)))
  )
    return true;
  if (!a || p.food <= 15 || ![a.cook, a.guard, a.patient].includes(p.id) || danger(s)) return false;
  return (
    (a.stage === 'cooking' && s.gameTime - a.started < 12) ||
    a.stage === 'deliver' ||
    (a.stage === 'decide' && !a.hidden) ||
    (a.stage === 'recover' && a.patient === p.id)
  );
}

export function wallReserved(s: GameState, p: Point) {
  const a = s.campLife?.arc;
  return (
    a?.wall?.x === p.x &&
    a.wall.y === p.y &&
    !a.hidden &&
    (['cooking', 'decide', 'deliver', 'recover', 'promise'].includes(a.stage) ||
      (a.stage === 'work' && a.work === 'table'))
  );
}

export function cookedMeal(s: GameState, cook: Pawn, kitchen: Point, dish?:Dish) {
  if (s.campLife?.version !== 1 && !cook.origin && !dish) return;
  const life = camp(s);
  life.recipeCount = (life.recipeCount ?? 0) + 1;
  const id = 'life-cook-' + life.recipeCount;
  life.meals.push({ id, cook: cook.id, at: point(kitchen), when: s.gameTime, batch:packMeal(s,cook,kitchen,dish), ...(dish ? {dish} : {}) });
  const capacity=dish || life.meals.some(m=>m.dish) ? 100 : 32;
  life.meals = life.meals.slice(-Math.min(capacity, Math.floor(s.resources.meal)));
  fact(s, id, cook, [], 'cooked', { raw_food: -(dish?recipes[dish].raw:2), meal: 1 }, undefined, point(kitchen));
  if (s.resources.meal !== 1) return;
  // An emergent opportunity also exists outside the optional landing, when an
  // injured mentor and an actual night worker are present for the last serving.
  if (!life.arc && cook.origin?.mentorId && (s.hour >= 18 || s.hour < 6)) {
    const patient = person(s, cook.origin.mentorId);
    const guard = s.pawns.find(
      (p) =>
        p !== cook &&
        p !== patient &&
        p.faction === 'colony' &&
        canMeet(s, p) &&
        p.schedule === 'night_owl' &&
        p.job.type !== 'idle'
    );
    if (
      patient &&
      guard &&
      patient.hp < patient.maxHp &&
      patient.food < 45 &&
      canMeet(s, patient) &&
      !danger(s)
    )
      life.arc = {
        id: 'life-' + ++life.serial,
        cook: cook.id,
        patient: patient.id,
        guard: guard.id,
        hearth: point(kitchen),
        stage: 'cooking',
        started: s.gameTime,
      };
  }
  const a = life.arc;
  if (!a || a.cook !== cook.id || a.stage !== 'cooking') return;
  a.stage = 'decide';
  a.asked = a.started = s.gameTime;
  setSpeechBubble(cook, '🍲', s.gameTime, 4, 'One serving left.');
  life.serial++;
}

export function ateMeal(s: GameState, eater: Pawn) {
  const life = s.campLife;
  if (!life?.meals.length) return;
  const a = life.arc;
  const index = servingIndex(s,eater,life.meals,
    (m) => !mealHeld(s) || !a || m.cook !== a.cook || m.when < (a.asked ?? 0)
  );
  if (index < 0) return;
  const [source] = life.meals.splice(index, 1);
  exposedToMeal(s,eater,source);
  const cook = person(s, source.cook);
  if (!cook || cook === eater) return source.dish;
  const id = source.id + '-ate';
  if (fact(s, id, eater, [cook], 'ate', { meal: -1 }, source.id))
    remember(s, eater, cook, id, cook.name + ' made my supper.', 1);
  return source.dish;
}

// A diner can pass the washing-up to a more rested companion, or return
// that small kindness on a later day. Only people within sight can be involved.
export function shareAPlace(s: GameState, eater: Pawn, table?: Tile) {
  if (!s.autonomy || !canMeet(s, eater) || danger(s)) return;
  const life = camp(s);
  if (!table && (life.arc || life.favors?.hearth || life.favors?.table || s.day > 3)) return;
  const first = life.favors?.table ?? life.favors?.hearth;
  const returning = !!table && !!life.favors?.table;
  if (returning && (!first || s.day <= first.day || life.favors?.return)) return;
  const nearby = s.pawns.filter(
    (c) =>
      c !== eater &&
      canMeet(s, c) &&
      Math.hypot(c.x - eater.x, c.y - eater.y) <= 2.8 &&
      hasLineOfSight(s, c.x, c.y, eater.x, eater.y)
  );
  const other = returning
    ? nearby.find(
        (p) =>
          (first?.actor === p.id && first.recipients.includes(eater.id)) ||
          (first?.actor === eater.id && first.recipients.includes(p.id))
      )
    : nearby.sort(
        (a, b) => Number(b.job.type === 'eat') - Number(a.job.type === 'eat') || b.rest - a.rest
      )[0];
  if (!other) return;
  const helper = returning
    ? first!.actor === other.id
      ? eater
      : other
    : eater.rest > other.rest
      ? eater
      : other;
  const guest = helper === eater ? other : eater;
  if (helper.rest < 32 || helper.hp < helper.maxHp * 0.65) return;
  const amount = Math.min(5, Math.floor(100 - guest.rest));
  if (amount < 1) return;
  const kind = returning ? 'return' : table ? 'table' : 'hearth';
  const id = 'life-place-' + kind;
  const event = fact(
    s,
    id,
    helper,
    [guest],
    returning ? 'returned the favor' : table ? 'cleared the table' : 'washed the bowls',
    undefined,
    returning ? first?.id : undefined,
    table ? point(table) : point(eater)
  );
  if (!event) return;
  const receipt = { ...event, restTransfer: amount };
  life.facts[0] = receipt;
  (life.favors ??= {})[kind] = receipt;
  helper.rest -= amount;
  guest.rest += amount;
  const text = returning
    ? 'My turn to wash up.'
    : guest.rest < 45
      ? 'Rest. I’ll wash up.'
      : 'I’ll take your bowl.';
  setSpeechBubble(helper, '🍲', s.gameTime, 5, text);
  setSpeechBubble(guest, '♥', s.gameTime, 5, 'Thanks, ' + helper.name + '!');
  remember(
    s,
    guest,
    helper,
    id,
    helper.name + (returning ? ' returned the favor and washed up for me.' : ' washed up so I could rest.'),
    returning ? 6 : 4
  );
  remember(
    s,
    helper,
    guest,
    id,
    (returning ? 'I returned the favor for ' : 'I washed up for ') + guest.name + '.',
    2
  );
  for (const id of event.witnesses) {
    const witness = person(s, id);
    if (witness)
      remember(s, witness, helper, event.id, 'I saw ' + helper.name + ' take care of the dishes.', 1);
  }
  life.serial++;
  addAlert(
    s,
    returning ? 'A favor returned' : table ? 'Our first table' : 'Bowls by the fire',
    helper.name +
      ' washed up for ' +
      guest.name +
      '. ' +
      guest.name +
      ' gained ' +
      amount +
      ' rest, ' +
      helper.name +
      ' spent ' +
      amount +
      '.',
    'good',
    event.at.x,
    event.at.y,
    { actorId: helper.id }
  );
}

export function chooseServing(s: GameState, choice: Serving) {
  const a = s.campLife?.arc;
  if (!a || a.stage !== 'decide' || s.resources.meal < 1 || danger(s)) return false;
  a.choice = choice;
  a.stage = 'deliver';
  a.hidden = false;
  a.started = s.gameTime;
  a.next = 0;
  camp(s).serial++;
  return true;
}

// A cook may allocate one existing serving to people nearby. The same
// delivery and refusal conditions as a player order still apply. An offer the
// player deliberately put away is left alone until its ordinary release.
function offerSupper(s: GameState, a: MealArc, cook: Pawn, patient: Pawn, guard: Pawn) {
  if (a.hidden || s.gameTime < a.started + 3 || !handsFreeActive(s) ||
      ![cook,patient,guard].every(p => canMeet(s,p) &&
        Math.hypot(p.x-cook.x,p.y-cook.y) <= 7 && hasLineOfSight(s,cook.x,cook.y,p.x,p.y))) return;
  const sharing = patient.food < 55 && guard.food < 55;
  if (!sharing && Math.min(patient.food,guard.food) > 45) return;
  const recipient = patient.food <= guard.food ? patient : guard;
  const choice = sharing ? 'split' : recipient === guard ? 'watch' : 'give';
  if (!chooseServing(s,choice)) return;
  const at = {actor:cook.id,plan:a.id,x:cook.x,y:cook.y};
  const fact = emitLiving(s,{...at,kind:'fact',text:cook.name + ' has one serving ready.'});
  a.servingDecision = emitLiving(s,{...at,kind:'decision',choice,causes:[fact],
    why:sharing ? 'Both are hungry.' : recipient.name + ' needs food first.',
    alternative:sharing ? 'feed one' : 'split',next:'Meet and serve the meal.',
    text:sharing ? cook.name + ' will split it between ' + patient.name + ' and ' + guard.name + '.' :
      cook.name + ' will bring it to ' + recipient.name + '.'});
}

function approach(s: GameState, a: Pawn, b: Pawn) {
  if (close(s, a, b)) return true;
  if (a.job.type !== 'idle') return false;
  const dest = point(b);
  const path = findPath(s, a.x, a.y, dest.x, dest.y, { faction: 'colony', adjacentOk: true });
  if (!path.length) return false;
  a.path = path;
  a.job = { type: 'move', targetId: b.id, targetX: dest.x, targetY: dest.y, label: 'Walking to ' + b.name };
  return false;
}

function deliver(s: GameState, a: MealArc, cook: Pawn, patient: Pawn, guard: Pawn) {
  if (![cook, patient, guard].every((c) => canMeet(s, c))) return;
  const recipients = a.choice === 'watch' ? [guard] : a.choice === 'give' ? [patient] : [patient, guard];
  if (!approach(s, cook, recipients[0]) || (recipients.length === 2 && !approach(s, guard, cook))) return;
  if (s.resources.meal < 1) return;
  const life = camp(s);
  const id = a.id + '-served';
  const meal = life.meals.find((m) => m.cook === cook.id && m.when >= (a.asked ?? 0));
  if (!meal) return;
  const e = fact(s, id, cook, recipients, a.choice!, { meal: -1 }, meal.id);
  if (!e) return;
  s.resources.meal--;
  if (s.kitchen) s.kitchen.meals=s.resources.meal;
  if (a.servingDecision) emitLiving(s,{actor:cook.id,plan:a.id,kind:'effect',action:'share',
    decision:a.servingDecision,target:meal.id,knownBy:[cook.id,...e.recipients,...e.witnesses],
    x:cook.x,y:cook.y,before:'1 reserved serving',after:'0 reserved servings',
    text:cook.name + ' served ' + recipients.map(p => p.name).join(' and ') + '.'});
  life.meals.splice(life.meals.indexOf(meal), 1);
  a.served = s.gameTime;
  a.owner = a.choice === 'watch' ? guard.id : patient.id;
  a.recoverAt = Math.min(patient.maxHp, patient.hp + 2);
  a.witnessIds = []; // Only someone who hears the later pledge may inherit it.
  for (const recipient of recipients) {
    recipient.food = Math.min(100, recipient.food + 74 / recipients.length);
    remember(
      s,
      recipient,
      cook,
      id,
      recipients.length === 2
        ? cook.name + ' shared the last meal with us.'
        : cook.name +
            (recipient === patient
              ? ' brought me the last serving when I was hurt.'
              : ' kept a meal for my watch.'),
      recipients.length === 2 ? 7 : 12
    );
    setSpeechBubble(recipient, '🍲', s.gameTime, 4, 'Thank you.');
  }
  if (a.choice === 'give' && e.witnesses.includes(guard.id))
    remember(s, guard, cook, id, 'I went on watch hungry. ' + cook.name + ' chose someone who was hurt.', -2);
  remember(s, cook, recipients[0], id, 'I saved food for ' + recipients[0].name + '.', 3);
  a.stage = 'recover';
  life.serial++;
}

export function siteForPromise(s: GameState, a: MealArc) {
  if (a.site && validSite(s, 'table', a.site, 12)) return a.site;
  return findSites(s, 'table', 12)[0];
}
export function brokenWall(s: GameState, a: MealArc) {
  const t = a.wall && tile(s, a.wall);
  return t?.structure?.type === 'wood_wall' && t.structure.hp < t.structure.maxHp ? t : undefined;
}

export function answerPromise(s: GameState, action: 'approve' | 'later' | 'defend' | 'release'): string {
  const life = camp(s),
    a = life.arc;
  if (!a || a.stage !== 'promise') return 'This offer has changed.';
  if (action === 'later') {
    a.hidden = true;
    a.retryAt = s.gameTime + SECONDS_PER_DAY;
    life.serial++;
    return '';
  }
  if (action === 'release') {
    a.stage = 'released';
    life.serial++;
    return '';
  }
  const owner = person(s, a.owner);
  if (
    !owner ||
    !canMeet(s, owner) ||
    !s.pawns.some((p) => p.id === a.cook && !p.dead && isAtCamp(p)) ||
    danger(s)
  )
    return 'Wait for the crew to be safe and available.';
  const dining=a.choice==='give' && action==='approve';
  const existing=dining && [...(getColonyIndex(s).structureTiles.table??[]),
    ...getColonyIndex(s).blueprints.filter(t=>t.blueprint?.structure==='table')].find(t=>
      !t.fire && t.designation!=='deconstruct' && diningSpots(s,t).length>=2);
  if (existing) {
    a.site=point(existing);
    a.tableReceipt=existing.blueprint?.projectId??existing.structure?.history?.id??'manual';
    // A finished table already meets the need. Keep the original offer to
    // cover a kitchen shift. A paid blueprint still needs its building done.
    a.work=existing.structure?'meal':'table';
    if (a.work==='meal') a.relieved=[];
    fact(s,a.id+'-linked',owner,[],'shared table already paid for',undefined,a.id+'-promise',a.site);
  } else if (action === 'defend') {
    const t = brokenWall(s, a);
    if (!t) return 'The wall is no longer damaged.';
    if (!s.pawns.some((p) => canMeet(s, p) && p.roles.builder && p.priorities?.builder !== 0))
      return 'Enable Build for a settler first.';
    a.site = point(t);
    a.work = 'wall';
  } else if (a.choice === 'give' && !getColonyIndex(s).structureCounts.table) {
    if (getColonyIndex(s).blueprints.some((t) => t.blueprint?.structure === 'table'))
      return 'A table is already planned. Let the crew finish it first.';
    const site = siteForPromise(s, a);
    if (!site) return 'No clear space near camp. Free a site or choose Later.';
    if (!a.site || a.site.x !== site.x || a.site.y !== site.y) {
      a.site = site;
      return 'The site changed. Review the new location.';
    }
    if (!s.pawns.some((p) => canMeet(s, p) && p.roles.builder && p.priorities?.builder !== 0))
      return 'Enable Build for a settler first.';
    const cost = STRUCTURES.table.cost.wood!;
    if (s.resources.wood - cost < (s.autonomy?.policy.reserve ?? 0))
      return 'Gather more wood to keep the colony reserve.';
    if (!applyToolBatch(s, [site], { category: 'build', structure: 'table' }).placed)
      return 'Could not place the table. Review the site.';
    tile(s, site).blueprint!.projectId = a.id;
    fact(s, a.id + '-commission', owner, [], 'table approved', { wood: -cost }, a.id + '-promise', site);
    a.work = 'table';
  } else if (a.choice === 'watch') {
    a.watchBonus = true;
    a.work = 'scout';
  } else {
    a.work = a.choice === 'split' ? 'shift' : 'meal';
    a.relieved = [];
  }
  a.stage = 'work';
  a.hidden = false;
  a.started = s.gameTime;
  life.serial++;
  return '';
}

function stepWork(s: GameState, a: MealArc, cook: Pawn, patient: Pawn, guard: Pawn) {
  const job = a.work;
  const site = a.site && tile(s, a.site);
  const owner = person(s, a.owner);
  if (!owner) return;
  if (job === 'table') {
    if (site?.blueprint?.projectId === a.id || (a.tableReceipt &&
        site?.blueprint?.structure==='table' && (site.blueprint.projectId??'manual')===a.tableReceipt)) return;
    if (site?.structure?.type !== 'table') {
      a.stage = 'released';
      camp(s).serial++;
      return;
    }
  } else if (job === 'wall') {
    if (brokenWall(s, a)) return;
    if (site?.structure?.type !== 'wood_wall') {
      a.stage = 'released';
      camp(s).serial++;
      return;
    }
  } else if (job === 'scout') {
    if (a.watchBonus) return;
  } else {
    const helpers = job === 'shift' ? [patient, guard] : [owner];
    const helper = helpers.find((p) => !a.relieved?.includes(p.id));
    if (helper) {
      if (!canMeet(s, helper) || !canMeet(s, cook) || !approach(s, helper, cook)) return;
      if (helper.rest < 20 || helper.job.type !== 'idle' || s.gameTime < a.started + 2) return;
      helper.rest -= 8;
      cook.rest = Math.min(100, cook.rest + 8);
      helper.idleWaitUntil = s.gameTime + 2;
      helper.job.label = 'Covering the kitchen';
      setSpeechBubble(helper, '🍲', s.gameTime, 3, 'I’ve got your shift.');
      a.relieved?.push(helper.id);
      a.started = s.gameTime;
      fact(s, a.id + '-shift-' + helper.id, helper, [cook], 'relief', undefined, a.id + '-served');
      return;
    }
  }
  a.hidden = false;
  a.stage = 'complete';
  a.completed = s.gameTime;
  const text =
    job === 'wall'
      ? 'The damaged wall is whole again.'
      : job === 'table'
        ? 'Our first kitchen table is ready.'
        : job === 'scout'
          ? 'The watch paid off on our next expedition.'
          : 'I had time to rest while the kitchen stayed open.';
  fact(s, a.id + '-kept', owner, [cook], job!, undefined, a.id + '-served', a.site);
  if (!cook.dead) remember(s, cook, owner, a.id + '-kept', owner.name + ' kept a promise. ' + text, 8);
  alert(s, 'A promise kept', text, a.site ?? cook);
  camp(s).serial++;
}

function ensureSocialFeed(s: GameState): SocialFeedState {
  const life = camp(s);
  const existing = life.socialFeed;
  if (
    existing &&
    Number.isFinite(existing.nextCheck) &&
    existing.lastTopicAt &&
    existing.rememberingSubjects &&
    Array.isArray(existing.recentBeats)
  ) {
    return existing;
  }
  const fresh: SocialFeedState = {
    nextCheck: 0,
    lastTopicAt: {},
    rememberingSubjects: {},
    recentBeats: [],
  };
  life.socialFeed = fresh;
  return fresh;
}

const REMEMBERING_PATTERN = /\bremember(?:ing|ed)?\b|\bpaid respects\b|\bmemorial\b|\bin memory of\b/i;

export function isRememberingBeatText(text: string): boolean {
  return REMEMBERING_PATTERN.test(text);
}

/**
 * Prevents repetitive "Remembering" spam by enforcing both a per-subject cooldown,
 * a global colony-wide remembering cooldown, and an anti-consecutive guard.
 */
export function canEmitRememberingBeat(
  s: GameState,
  actorId: string,
  subjectId: string,
  cooldownSec = 240
): boolean {
  const feed = s.campLife?.socialFeed;
  if (!feed) return true;
  if (feed.lastTopic === 'remembering' && s.gameTime - (feed.lastRememberingAt ?? -Infinity) < 360) {
    return false;
  }
  if (feed.lastRememberingAt !== undefined && s.gameTime - feed.lastRememberingAt < 120) {
    return false;
  }
  const subjectKey = `${actorId}:${subjectId}`;
  const lastForSubject = feed.rememberingSubjects[subjectKey];
  if (lastForSubject !== undefined && s.gameTime - lastForSubject < cooldownSec) {
    return false;
  }
  return true;
}

export function recordSocialBeat(
  s: GameState,
  input: {
    topic: SocialBeatTopic;
    newsCategory: NewsCategory;
    actor: Pawn;
    other?: Pawn;
    subjectId?: string;
    title: string;
    text: string;
    evidence: string;
    actionEffect?: string;
    dedupeKey: string;
    plan?: string;
    emitWatch?: boolean;
  }
): SocialBeatRecord | null {
  const feed = ensureSocialFeed(s);
  if (feed.recentBeats.some((b) => b.dedupeKey === input.dedupeKey)) {
    return null;
  }

  const isRemembering =
    input.topic === 'remembering' || isRememberingBeatText(`${input.title} ${input.text}`);
  const subject = input.subjectId ?? input.other?.id ?? 'colony';
  if (isRemembering && !canEmitRememberingBeat(s, input.actor.id, subject)) {
    return null;
  }

  const lastSameTopic = feed.lastTopicAt[input.topic];
  if (lastSameTopic !== undefined && s.gameTime - lastSameTopic < 90) {
    return null;
  }

  const life = camp(s);
  const id = `social-${++life.serial}`;
  const record: SocialBeatRecord = {
    id,
    topic: input.topic,
    newsCategory: input.newsCategory,
    sim: s.gameTime,
    day: s.day,
    hour: s.hour,
    actorId: input.actor.id,
    otherId: input.other?.id,
    title: input.title,
    text: input.text,
    evidence: input.evidence,
    actionEffect: input.actionEffect,
    dedupeKey: input.dedupeKey,
  };

  feed.recentBeats.unshift(record);
  if (feed.recentBeats.length > 12) feed.recentBeats.length = 12;
  feed.lastTopic = input.topic;
  feed.lastTopicAt[input.topic] = s.gameTime;
  if (isRemembering) {
    feed.lastRememberingAt = s.gameTime;
    feed.rememberingSubjects[`${input.actor.id}:${subject}`] = s.gameTime;
  }
  for (const k of Object.keys(feed.rememberingSubjects)) {
    if (s.gameTime - feed.rememberingSubjects[k] > 600) delete feed.rememberingSubjects[k];
  }

  const plan = input.plan ?? `${input.newsCategory}-${id}`;
  announce(s, {
    actor: input.actor,
    other: input.other,
    category: input.newsCategory,
    title: input.title,
    text: input.text,
    plan,
  });

  if (input.emitWatch !== false && handsFreeActive(s)) {
    emitLiving(s, {
      kind: 'fact',
      actor: input.actor.id,
      other: input.other?.id,
      plan,
      action: input.topic,
      text: input.text,
      x: input.actor.x,
      y: input.actor.y,
    });
  }

  return record;
}

/**
 * RF-106: Introduces one grounded early bond beat in minutes 3-5 (180..300s)
 * without selecting any special scenario, visibly altering an action and
 * transferring real effort/relief between two colonists.
 */
export function evaluateEarlyBondAction(s: GameState): EarlyBondOutcome | null {
  if (s.gameOver || s.victory || danger(s)) return null;
  if (s.campLife?.arc && s.campLife.arc.stage !== 'complete' && s.campLife.arc.stage !== 'released') {
    return null;
  }
  if (s.gameTime < 180 || s.gameTime > 300) return null;
  if (s.campLife?.socialFeed?.earlyBond) return null;

  const awake = s.pawns
    .filter(
      (p) =>
        p.faction === 'colony' &&
        !p.dead &&
        !p.downed &&
        isAtCamp(p) &&
        !p.drafted &&
        p.bleeding <= 0 &&
        p.mentalBreakUntil <= s.gameTime
    )
    .sort((a, b) => a.id.localeCompare(b.id));

  if (awake.length < 2) return null;

  // Choose the best grounded helper -> beneficiary pair based on real bond & fatigue gap
  let bestPair: { helper: Pawn; beneficiary: Pawn; basis: string; score: number } | undefined;
  for (const helper of awake) {
    if (helper.rest < 40) continue;
    for (const beneficiary of awake) {
      if (helper.id === beneficiary.id) continue;
      const rel = getRelation(s, helper.id, beneficiary.id);
      if (rel.status === 'rival' || rel.opinion < -15) continue;
      const isMentor =
        helper.origin?.mentorId === beneficiary.id || beneficiary.origin?.mentorId === helper.id;
      const owes = helper.owedLifeTo === beneficiary.id;
      const fatigueGap = helper.rest - beneficiary.rest;
      const needGap = Math.max(0, 85 - beneficiary.rest) + Math.max(0, 75 - beneficiary.food) * 0.5;
      const score =
        (owes ? 40 : 0) +
        (isMentor ? 22 : 0) +
        rel.opinion * 0.6 +
        (helper.trait === 'Kind' ? 12 : 0) +
        fatigueGap * 0.8 +
        needGap * 0.4;
      const basis = owes
        ? 'life debt'
        : isMentor
          ? 'mentorship bond'
          : rel.opinion >= 15
            ? `mutual trust (${rel.opinion})`
            : helper.trait === 'Kind'
              ? 'steady camp camaraderie'
              : 'early survival partnership';
      if (!bestPair || score > bestPair.score) {
        bestPair = { helper, beneficiary, basis, score };
      }
    }
  }

  if (!bestPair) return null;
  const { helper, beneficiary, basis } = bestPair;
  const restTransferred = Math.min(6, Math.max(3, Math.floor(Math.max(12, 100 - beneficiary.rest) * 0.2)));
  helper.rest = Math.max(18, helper.rest - restTransferred);
  beneficiary.rest = Math.min(100, beneficiary.rest + restTransferred);
  beneficiary.joy = Math.min(100, (beneficiary.joy ?? 70) + 5);

  let actionChanged: string;
  if (beneficiary.job.type === 'idle') {
    beneficiary.job = {
      ...beneficiary.job,
      label: `Taking a breather (${helper.name} covered)`,
    };
    beneficiary.idleWaitUntil = Math.max(beneficiary.idleWaitUntil ?? 0, s.gameTime + 2.5);
    actionChanged = `${helper.name} took on chores (-${restTransferred} rest) so ${beneficiary.name} paused to catch a breather (+${restTransferred} rest).`;
  } else if (helper.job.type === 'idle') {
    helper.job = {
      ...helper.job,
      label: `Covering chores for ${beneficiary.name}`,
    };
    helper.idleWaitUntil = Math.max(helper.idleWaitUntil ?? 0, s.gameTime + 2.5);
    actionChanged = `${helper.name} stepped in to cover camp chores (-${restTransferred} rest) so ${beneficiary.name} stayed steady on ${beneficiary.job.label.toLowerCase()} (+${restTransferred} rest).`;
  } else {
    actionChanged = `${helper.name} traded effort (-${restTransferred} rest) to relieve ${beneficiary.name} during ${beneficiary.job.label.toLowerCase()} (+${restTransferred} rest).`;
  }

  const factId = 'life-early-bond';
  const ev = fact(s, factId, helper, [beneficiary], 'early_bond_relief', undefined, basis, point(helper));
  if (ev) ev.restTransfer = restTransferred;

  adjustRelation(s, helper.id, beneficiary.id, 4, true);
  remember(
    s,
    beneficiary,
    helper,
    factId,
    `${helper.name} stepped in early (${basis}) so I could recover ${restTransferred} rest.`,
    4
  );
  remember(
    s,
    helper,
    beneficiary,
    factId,
    `I covered extra chores for ${beneficiary.name} during our first days.`,
    2
  );
  setSpeechBubble(helper, '🤝', s.gameTime, 4.5, `Take five, ${beneficiary.name}.`);
  setSpeechBubble(beneficiary, '♥', s.gameTime, 4.5, `Owe you one, ${helper.name}.`);

  const outcome: EarlyBondOutcome = {
    factId,
    sim: s.gameTime,
    day: s.day,
    actorId: helper.id,
    beneficiaryId: beneficiary.id,
    bondBasis: basis,
    actionChanged,
    restTransferred,
    opinionDelta: 4,
  };
  const feed = ensureSocialFeed(s);
  feed.earlyBond = outcome;

  recordSocialBeat(s, {
    topic: 'early_bond_action',
    newsCategory: 'house',
    actor: helper,
    other: beneficiary,
    title: 'An early helping hand',
    text: actionChanged,
    evidence: `Real ${basis}: ${helper.name} spent ${restTransferred} rest for ${beneficiary.name}.`,
    actionEffect: actionChanged,
    dedupeKey: `${factId}:${helper.id}:${beneficiary.id}`,
    plan: 'house-early-bond',
  });

  return outcome;
}

interface CandidateBeat {
  topic: SocialBeatTopic;
  newsCategory: NewsCategory;
  actor: Pawn;
  other?: Pawn;
  subjectId?: string;
  title: string;
  text: string;
  evidence: string;
  actionEffect?: string;
  dedupeKey: string;
  priorityBoost: number;
  onEmit?: () => void;
}

function collectGroundedSocialCandidates(s: GameState, windowIndex: number): CandidateBeat[] {
  const crew = s.pawns
    .filter((p) => p.faction === 'colony' && !p.dead && !p.downed && isAtCamp(p) && !p.drafted)
    .sort((a, b) => a.id.localeCompare(b.id));
  if (crew.length < 2) return [];

  const idx = getColonyIndex(s);
  const candidates: CandidateBeat[] = [];
  const [first, second] = crew;

  // 1. Ambition friction (grounded in real lifeStats, origin ambition, rest/overtime)
  const busiest = [...crew].sort(
    (a, b) =>
      (b.lifeStats?.structuresBuilt ?? 0) +
        (b.lifeStats?.mealsCooked ?? 0) +
        (b.lifeStats?.cropsHarvested ?? 0) +
        (b.lifeStats?.tilesMined ?? 0) -
      ((a.lifeStats?.structuresBuilt ?? 0) +
        (a.lifeStats?.mealsCooked ?? 0) +
        (a.lifeStats?.cropsHarvested ?? 0) +
        (a.lifeStats?.tilesMined ?? 0)) || a.id.localeCompare(b.id)
  )[0];
  const counterpart = crew.find((p) => p.id !== busiest.id) ?? second;
  const totalWork =
    (busiest.lifeStats?.structuresBuilt ?? 0) +
    (busiest.lifeStats?.mealsCooked ?? 0) +
    (busiest.lifeStats?.cropsHarvested ?? 0) +
    (busiest.lifeStats?.tilesMined ?? 0);
  if (totalWork > 0 || busiest.origin?.ambition || s.activeEdict === 'overtime') {
    const goalHint = busiest.origin?.ambition ?? 'pushing camp output';
    candidates.push({
      topic: 'ambition_friction',
      newsCategory: 'house',
      actor: busiest,
      other: counterpart,
      title: 'Ambition and pacing',
      text:
        s.activeEdict === 'overtime'
          ? `${busiest.name} pushed through overtime toward ${goalHint} (${totalWork} tasks logged), while ${counterpart.name} warned the pace is draining rest (${Math.round(counterpart.rest)}%).`
          : `${busiest.name} pressed to advance ${goalHint} (${totalWork} completed works), while ${counterpart.name} urged keeping reserves and rest steady.`,
      evidence: `lifeStats=${totalWork}, rest=${Math.round(counterpart.rest)}, edict=${s.activeEdict ?? 'balanced'}`,
      dedupeKey: `ambition:${windowIndex}:${busiest.id}:${counterpart.id}`,
      priorityBoost: s.activeEdict === 'overtime' || busiest.rest < 45 ? 10 : 6,
    });
  }

  // 2. Mentorship milestone (grounded in real skill gap >= 2 or mentorId)
  const skillKeys: Array<keyof Pawn['skills']> = [
    'construction',
    'cooking',
    'growing',
    'medical',
    'mining',
    'intellectual',
    'shooting',
  ];
  let bestMentorPair: { mentor: Pawn; pupil: Pawn; skill: keyof Pawn['skills']; gap: number } | undefined;
  for (const m of crew) {
    for (const p of crew) {
      if (m.id === p.id) continue;
      for (const sk of skillKeys) {
        const gap = m.skills[sk] - p.skills[sk];
        if (gap >= 2 && (!bestMentorPair || gap > bestMentorPair.gap)) {
          bestMentorPair = { mentor: m, pupil: p, skill: sk, gap };
        }
      }
    }
  }
  if (bestMentorPair) {
    const { mentor, pupil, skill } = bestMentorPair;
    candidates.push({
      topic: 'mentorship_milestone',
      newsCategory: 'house',
      actor: mentor,
      other: pupil,
      title: 'Workshop mentorship',
      text: `${mentor.name} (Lv ${mentor.skills[skill]} ${skill}) walked ${pupil.name} (Lv ${pupil.skills[skill]}) through practical ${skill} technique between shifts.`,
      evidence: `skill=${skill}, mentorLv=${mentor.skills[skill]}, pupilLv=${pupil.skills[skill]}`,
      dedupeKey: `mentor:${windowIndex}:${mentor.id}:${pupil.id}:${skill}`,
      priorityBoost: 7,
      onEmit: () => {
        adjustRelation(s, pupil.id, mentor.id, 2, true);
      },
    });
  }

  // 3. Gratitude / open debt (grounded in owedLifeTo, campLife.favors, or strongest positive bond)
  const debtor = crew.find((p) => p.owedLifeTo && crew.some((c) => c.id === p.owedLifeTo));
  const favoredActor = debtor
    ? { from: debtor, to: crew.find((c) => c.id === debtor.owedLifeTo)!, basis: 'a life debt' }
    : (() => {
        let top: { from: Pawn; to: Pawn; op: number } | undefined;
        for (const a of crew) {
          for (const b of crew) {
            if (a.id === b.id) continue;
            const op = getRelation(s, a.id, b.id).opinion;
            if (!top || op > top.op) top = { from: a, to: b, op };
          }
        }
        return top && top.op >= 5
          ? { from: top.from, to: top.to, basis: `standing trust (${top.op})` }
          : { from: first, to: second, basis: 'shared camp duties' };
      })();
  candidates.push({
    topic: 'gratitude_debt',
    newsCategory: 'ring',
    actor: favoredActor.from,
    other: favoredActor.to,
    title: 'Gratitude and open debts',
    text: `${favoredActor.from.name} acknowledged ${favoredActor.basis} with ${favoredActor.to.name} and offered to pick up the next awkward chore.`,
    evidence: `basis=${favoredActor.basis}`,
    dedupeKey: `debt:${windowIndex}:${favoredActor.from.id}:${favoredActor.to.id}`,
    priorityBoost: debtor ? 11 : 6,
  });

  // 4. Rivalry / priority debate (grounded in real opinion tension, traits, or beliefs)
  let tensePair: { a: Pawn; b: Pawn; op: number; reason: string } | undefined;
  for (const a of crew) {
    for (const b of crew) {
      if (a.id >= b.id) continue;
      const op = Math.min(getRelation(s, a.id, b.id).opinion, getRelation(s, b.id, a.id).opinion);
      const creedA = s.beliefs?.people[a.id]?.creed;
      const creedB = s.beliefs?.people[b.id]?.creed;
      const diffCreed = creedA && creedB && creedA !== creedB;
      const traitClash =
        (a.trait === 'Abrasive' || b.trait === 'Abrasive') ||
        (a.trait === 'Industrious' && b.trait === 'Lazy') ||
        (a.trait === 'Lazy' && b.trait === 'Industrious');
      if (op <= -5 || diffCreed || traitClash) {
        const reason =
          op <= -5
            ? `strained opinion (${op})`
            : diffCreed
              ? `differing camp creeds (${creedA} vs ${creedB})`
              : `clashing habits (${a.trait} vs ${b.trait})`;
        if (!tensePair || op < tensePair.op) tensePair = { a, b, op, reason };
      }
    }
  }
  const debaterA = tensePair?.a ?? first;
  const debaterB = tensePair?.b ?? second;
  const debateBasis =
    tensePair?.reason ??
    `competing shift priorities (${debaterA.job.label.toLowerCase()} vs ${debaterB.job.label.toLowerCase()})`;
  candidates.push({
    topic: 'rivalry_debate',
    newsCategory: 'belief',
    actor: debaterA,
    other: debaterB,
    title: 'Camp priorities debate',
    text: `${debaterA.name} and ${debaterB.name} debated camp priorities over ${debateBasis}, agreeing to judge by tomorrow's results.`,
    evidence: debateBasis,
    dedupeKey: `debate:${windowIndex}:${debaterA.id}:${debaterB.id}`,
    priorityBoost: tensePair ? 10 : 5,
  });

  // 5. Leadership succession concern (grounded in real mayorId, absence, vacancy, or civic heir)
  const mayor = s.mayorId ? s.pawns.find((p) => p.id === s.mayorId) : undefined;
  const speaker = crew.find((p) => p.id !== mayor?.id) ?? first;
  const listener = crew.find((p) => p.id !== speaker.id) ?? second;
  const succText = !mayor
    ? `${speaker.name} asked ${listener.name} who should carry camp leadership once ${s.colonyName} grows past ${crew.length} settlers.`
    : mayor.dead
      ? `${speaker.name} and ${listener.name} weighed who should succeed the late ${mayor.name} at the next council.`
      : !isAtCamp(mayor)
        ? `${speaker.name} checked with ${listener.name} on keeping camp decisions steady while ${mayor.name} is away.`
        : `${speaker.name} and ${listener.name} discussed whether ${mayor.name} has a clear backup if winter strains leadership.`;
  candidates.push({
    topic: 'leadership_succession',
    newsCategory: 'inheritance',
    actor: speaker,
    other: listener,
    title: 'Succession talk',
    text: succText,
    evidence: `mayor=${mayor?.name ?? 'vacant'}, crew=${crew.length}`,
    dedupeKey: `succession:${windowIndex}:${speaker.id}:${mayor?.id ?? 'none'}`,
    priorityBoost: !mayor || mayor.dead || !isAtCamp(mayor) ? 9 : 5,
  });

  // 6. Craft pride (grounded in real built structures or lifeStats production)
  const totalStructures = Object.values(idx.structureCounts).reduce((sum, n) => sum + (n ?? 0), 0);
  const crafter = [...crew].sort(
    (a, b) =>
      (b.lifeStats?.structuresBuilt ?? 0) * 3 +
        (b.lifeStats?.mealsCooked ?? 0) * 2 +
        (b.lifeStats?.researchPoints ?? 0) * 0.2 -
      ((a.lifeStats?.structuresBuilt ?? 0) * 3 +
        (a.lifeStats?.mealsCooked ?? 0) * 2 +
        (a.lifeStats?.researchPoints ?? 0) * 0.2) || a.id.localeCompare(b.id)
  )[0];
  const admirer = crew.find((p) => p.id !== crafter.id) ?? second;
  if (totalStructures > 0 || s.stats.structuresBuilt > 0 || s.stats.mealsCooked > 0) {
    candidates.push({
      topic: 'craft_pride',
      newsCategory: 'market',
      actor: crafter,
      other: admirer,
      title: 'Craft pride in camp',
      text: `${crafter.name} inspected ${s.colonyName}'s workshop progress (${totalStructures} built structures, ${Math.floor(s.resources.wood)} wood, ${Math.floor(s.resources.steel)} steel); ${admirer.name} credited the steady handiwork.`,
      evidence: `structures=${totalStructures}, mealsCooked=${s.stats.mealsCooked}`,
      dedupeKey: `craft:${windowIndex}:${crafter.id}:${totalStructures}`,
      priorityBoost: 7,
    });
  }

  // 7. Shared meal (grounded in real meals stocked / hearth / table)
  const mealStock = Math.floor(s.resources.meal);
  if (mealStock > 0 || s.stats.mealsCooked > 0) {
    const hasTable = (idx.structureCounts.table ?? 0) > 0;
    candidates.push({
      topic: 'shared_meal',
      newsCategory: 'house',
      actor: first,
      other: second,
      title: hasTable ? 'Supper at the table' : 'Rations by the fire',
      text: `${first.name} and ${second.name} shared a quiet meal ${hasTable ? 'at the camp table' : 'by the hearth'} (${mealStock} meals in pantry) and compared notes on tomorrow's tasks.`,
      evidence: `meals=${mealStock}, cooked=${s.stats.mealsCooked}, table=${hasTable}`,
      dedupeKey: `meal:${windowIndex}:${first.id}:${second.id}`,
      priorityBoost: hasTable ? 6 : 4,
    });
  }

  // 8. Remembering (ONLY if a real fallen settler exists, strictly rate-limited & lowest priority!)
  const fallen = s.pawns.find((p) => p.faction === 'colony' && p.dead);
  if (fallen && canEmitRememberingBeat(s, first.id, fallen.id)) {
    candidates.push({
      topic: 'remembering',
      newsCategory: 'belief',
      actor: first,
      other: second,
      subjectId: fallen.id,
      title: `Remembering ${fallen.name}`,
      text: `${first.name} paused with ${second.name} to remember ${fallen.name} before returning to camp duties.`,
      evidence: `deceased=${fallen.id}`,
      dedupeKey: `remember:${windowIndex}:${first.id}:${fallen.id}`,
      priorityBoost: -20, // Never crowd out fresh non-remembering topics!
    });
  }

  return candidates;
}

/**
 * Diversifies organic social beats strictly grounded in real simulation facts,
 * ensuring minutes 20-30 (1200..1800s) produce >= 2 distinct non-repetitive topics
 * while throttling "Remembering".
 */
export function evaluateOrganicSocialBeats(s: GameState): SocialBeatRecord | null {
  if (s.gameOver || s.victory || danger(s)) return null;
  if (s.campLife?.arc && s.campLife.arc.stage !== 'complete' && s.campLife.arc.stage !== 'released') {
    return null;
  }

  const feed = ensureSocialFeed(s);
  const windowIndex = Math.floor(s.gameTime / 600);
  const windowStart = windowIndex * 600;
  const windowEnd = windowStart + 600;
  const windowMetrics = getSocialWindowMetrics(s, windowStart, windowEnd);
  const seenTopicsInWindow = new Set<SocialBeatTopic>(windowMetrics.topics);
  const seenNewsCatsInWindow = new Set<NewsCategory>(windowMetrics.newsCategories);

  const candidates = collectGroundedSocialCandidates(s, windowIndex).filter((c) => {
    if (feed.recentBeats.some((b) => b.dedupeKey === c.dedupeKey)) return false;
    const lastAt = feed.lastTopicAt[c.topic];
    if (lastAt !== undefined && s.gameTime - lastAt < 90) return false;
    if (c.topic === 'remembering' && !canEmitRememberingBeat(s, c.actor.id, c.subjectId ?? 'colony')) {
      return false;
    }
    return true;
  });

  if (candidates.length === 0) return null;

  // Prefer fresh topics & fresh campNews categories in the current 10-minute window,
  // avoid back-to-back repeats, and always prefer non-remembering topics first.
  const nonRemembering = candidates.filter((c) => c.topic !== 'remembering');
  const pool = nonRemembering.length > 0 ? nonRemembering : candidates;

  const scoreCandidate = (c: CandidateBeat): number => {
    let score = c.priorityBoost;
    if (!seenTopicsInWindow.has(c.topic)) score += 30;
    if (!seenNewsCatsInWindow.has(c.newsCategory)) score += 24;
    if (feed.lastTopic === c.topic) score -= 25;
    const age = feed.lastTopicAt[c.topic] === undefined ? 600 : s.gameTime - feed.lastTopicAt[c.topic]!;
    score += Math.min(20, age / 20);
    return score;
  };

  pool.sort((a, b) => scoreCandidate(b) - scoreCandidate(a) || a.topic.localeCompare(b.topic));
  const chosen = pool[0];
  const emitted = recordSocialBeat(s, {
    topic: chosen.topic,
    newsCategory: chosen.newsCategory,
    actor: chosen.actor,
    other: chosen.other,
    subjectId: chosen.subjectId,
    title: chosen.title,
    text: chosen.text,
    evidence: chosen.evidence,
    actionEffect: chosen.actionEffect,
    dedupeKey: chosen.dedupeKey,
  });
  if (emitted && chosen.onEmit) chosen.onEmit();
  return emitted;
}

/**
 * Inspectable telemetry for any simulation time window (e.g. minutes 20-30 = 1200..1800s).
 */
export function getSocialWindowMetrics(
  s: GameState,
  fromSec: number,
  toSec: number
): {
  totalBeats: number;
  distinctTopics: number;
  topics: SocialBeatTopic[];
  rememberingCount: number;
  newsCategories: NewsCategory[];
} {
  const beats = (s.campLife?.socialFeed?.recentBeats ?? []).filter(
    (b) => b.sim >= fromSec && b.sim <= toSec
  );
  const topics = [...new Set(beats.map((b) => b.topic))];
  const rememberingCount = beats.filter(
    (b) => b.topic === 'remembering' || isRememberingBeatText(`${b.title} ${b.text}`)
  ).length;
  const newsEntries = (s.campNews?.entries ?? []).filter(
    (n) => n.sim >= fromSec && n.sim <= toSec
  );
  const newsCategories = [...new Set(newsEntries.map((n) => n.category))];
  return {
    totalBeats: beats.length,
    distinctTopics: topics.length,
    topics,
    rememberingCount,
    newsCategories,
  };
}

export function stepCampLife(s: GameState) {
  const life = s.campLife,
    a = life?.arc;
  if (!life || !a || a.stage === 'released' || a.stage === 'complete') {
    // Ordinary living play (no active Last Meal tutorial arc):
    // Keep cold starts and < 3 min runs untouched; trigger RF-106 early bond in 3-5 min
    // and diversified grounded social news across the 30-minute Watch arc.
    if (s.gameTime >= 180 && !s.gameOver && !s.victory) {
      const feed = ensureSocialFeed(s);
      if (s.gameTime <= 300 && !feed.earlyBond) {
        evaluateEarlyBondAction(s);
      }
      if (s.gameTime >= feed.nextCheck) {
        const inLateWatch = s.gameTime >= 1200 && s.gameTime <= 1800;
        const lateMetrics = inLateWatch ? getSocialWindowMetrics(s, 1200, 1800) : null;
        const needDiversity = Boolean(inLateWatch && lateMetrics && lateMetrics.distinctTopics < 2);
        const cadence = s.gameTime > 2400 ? 1200 : needDiversity ? 95 : 155;
        feed.nextCheck = s.gameTime + cadence;
        evaluateOrganicSocialBeats(s);
      }
    }
    return;
  }
  if ((a.next ?? 0) > s.gameTime) return;
  a.next = s.gameTime + 0.32;
  const cook = person(s, a.cook),
    patient = person(s, a.patient),
    guard = person(s, a.guard);
  const release = (reason: string) => {
    a.hidden = false;
    a.stage = 'released';
    a.reason = reason;
    life.serial++;
    alert(s, 'Plans changed', reason, a.hearth);
  };
  if (!cook || !patient || !guard || cook.dead)
    return release('The kitchen crew changed. No further orders were placed.');
  if (danger(s)) {
    if (mealHeld(s) && (s.gameTime - a.started > 32 || Math.min(patient.food, guard.food) <= 12))
      release('The crew needs the food now. The last serving is available again.');
    return;
  }
  if (a.stage === 'cooking') {
    if (s.gameTime - a.started > 30)
      release('Cooking was interrupted. The crew will look after their own meals.');
    return;
  }
  if (a.stage === 'decide' || a.stage === 'deliver') {
    if (
      patient.dead ||
      guard.dead ||
      s.resources.meal < 1 ||
      s.gameTime - a.started > 32 ||
      Math.min(patient.food, guard.food) <= 12
    )
      return release('The serving is no longer reserved. Check food and health in Colony.');
    if (a.stage === 'decide') offerSupper(s, a, cook, patient, guard);
    else deliver(s, a, cook, patient, guard);
    return;
  }
  if (a.stage === 'work') {
    if (
      (a.work === 'scout' && guard.dead) ||
      (a.work === 'shift' && (patient.dead || guard.dead)) ||
      (a.work === 'meal' && person(s, a.owner)?.dead)
    )
      return release('The crew can no longer cover the shift.');
    return stepWork(s, a, cook, patient, guard);
  }
  const owner = person(s, a.owner);
  if (!owner || owner.dead) {
    const heir = s.pawns.find(
      (c) =>
        c.id !== cook.id &&
        c.id !== a.owner &&
        !c.dead &&
        c.faction === 'colony' &&
        canMeet(s,c) &&
        a.witnessIds?.includes(c.id) &&
        owner &&
        (getRelation(s, c.id, owner.id).opinion >= 30 || c.familyIds?.includes(owner.id))
    );
    if (!heir)
      return release('The promise ended with its maker. No friend who heard it is able to continue.');
    a.owner = heir.id;
    a.successor = heir.id;
    a.stage = 'promise';
    a.hidden = false;
    life.serial++;
  }
  if (a.stage === 'recover') {
    if (a.choice !== 'watch' && !a.successor && patient.hp < (a.recoverAt ?? 0)) {
      if (patient.job.type === 'idle' && canMeet(s, patient)) planRest(s, patient, true);
      return;
    }
    if (
      s.gameTime - (a.served ?? 0) < 4 ||
      !owner ||
      !isAtCamp(owner) ||
      !canMeet(s, owner) ||
      !canMeet(s, cook)
    )
      return;
    a.stage = 'promise';
    a.site = a.choice === 'give' ? siteForPromise(s, a) : undefined;
    const id = a.id + '-promise';
    const pledge = fact(s, id, owner, [cook], 'promise', undefined, a.id + '-served');
    a.witnessIds = pledge?.witnesses ?? [];
    if (
      a.choice === 'watch' &&
      life.facts.find((f) => f.id === a.id + '-served')?.witnesses.includes(patient.id)
    )
      remember(s, patient, cook, id, 'I want to ask ' + cook.name + ' why the night watch came first.', -2);
    remember(s, owner, cook, id, 'I owe ' + cook.name + ' a favor after that last meal.', 4);
    setSpeechBubble(owner, '♥', s.gameTime, 4, 'My turn to help.');
    life.serial++;
  }
  if (a.stage === 'promise' && a.hidden && s.gameTime >= (a.retryAt ?? Infinity)) {
    a.hidden = false;
    life.serial++;
  }
}
