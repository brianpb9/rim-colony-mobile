import { packMeal, exposedToMeal, type Batch } from '../world/pantryCare';
import { recipes, servingIndex, type Dish } from '../recipes';
import { handsFreeActive, emitLiving } from '../ai/living';
import { SECONDS_PER_DAY, STRUCTURES } from '../constants';
import { getColonyIndex, markGridDirty } from '../colonyIndex';
import { findPath, isTileWalkable } from '../pathfinding';
import { addPawnMemory, getRelation, setSpeechBubble } from '../social/social';
import { availableForAssignment, isAtCamp } from '../character/journey';
import { planRest } from '../character/rest';
import { applyToolBatch, addAlert, hasLineOfSight } from '../engine';
import { diningSpots, findSites, validSite } from '../ai/projectSites';
import type { GameState, Pawn, Tile } from '../types';

export type Point = { x: number; y: number };
export type Serving = 'give' | 'split' | 'watch';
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
  const event = {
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

export function stepCampLife(s: GameState) {
  const life = s.campLife,
    a = life?.arc;
  if (!life || !a || a.stage === 'released' || a.stage === 'complete' || (a.next ?? 0) > s.gameTime) return;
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
