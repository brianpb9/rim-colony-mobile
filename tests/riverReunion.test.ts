import { createInitialGameState } from '../src/game/mapGen';
import { loadSaveSlot, saveGame } from '../src/game/storage';
import { adjustRelation, getRelation } from '../src/game/social/social';
import { learnFromWork } from '../src/game/social/learning';
import { isTileWalkable } from '../src/game/pathfinding';
import { stepSimulation } from '../src/game/engine';
import {
  actOnRiverLead, answerReunion, chooseFirstLightPath, riverWitness, settleRiverLight, stepFirstLight,
} from '../src/game/story/firstLight';
import type { GameState, Pawn } from '../src/game/types';

const watch = (s: GameState) => s.firstLight!.riverWatch!;
const person = (s: GameState, id: string | undefined) => s.pawns.find(p => p.id === id)!;
const seeker = (s: GameState) => person(s,s.firstLight!.strangerId);
const medic = (s: GameState) => person(s,watch(s).friendId);
const host = (s: GameState) => person(s,watch(s).witnessId);
const meeting = (s: GameState) => 'river-reunion-' + medic(s).id;
const mutual = (s: GameState, a: Pawn, b: Pawn, expected: number) =>
  getRelation(s,a.id,b.id).opinion === expected && getRelation(s,b.id,a.id).opinion === expected;
const tick = (s: GameState) => stepFirstLight(s,.1);
const copy = (s: GameState): GameState => structuredClone(s);

function atCamp(s: GameState, p: Pawn, dx = 0) {
  const row = s.tiles[Math.floor(s.height/2)];
  const tile = row[Math.floor(s.width/2) + dx];
  if (!isTileWalkable(tile)) throw Error('Invalid camp fixture');
  p.x = tile.x + .5;
  p.y = tile.y + .5;
  p.path = [];
  p.job = {type:'idle',label:'Idle'};
}

export function runRiverReunionTests() {
  let assertions = 0;
  function check(value: unknown, message: string) {
    if (!value) throw Error(message);
    assertions++;
  }
  const reload = (s: GameState) => {
    check(saveGame(s).ok, 'Could not save river state');
    const next = loadSaveSlot(s.colonyId!)!;
    check(next?.firstLight, 'Lost First Light on reload');
    return next;
  };
  const old = Math.random;
  let seed = 5381;
  Math.random = () => ((seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296);
  try {
    const base = createInitialGameState('River','temperate','classic','crashlanded',undefined,[],true);
    base.firstLight!.stage = 'stranger_choice';
    chooseFirstLightPath(base,'camp_beacon');
    base.nextEventAt = 999999;
    atCamp(base,seeker(base));
    const offered = riverWitness(base,true)!;
    check(offered.id === seeker(base).id, 'Seeker not offered as lookout');
    const sameHost = copy(base);
    offered.rest = 26;
    const cost = base.pawns.map(c => c.rest);
    check(!actOnRiverLead(base,'lookout',offered.id), 'A stale offer silently substituted another person');
    check(!watch(base) && base.pawns.every((p,i) => p.rest === cost[i]), 'Stale offer spent rest');
    const alternate = riverWitness(base,true)!;
    check(alternate.id !== offered.id && actOnRiverLead(base,'lookout',alternate.id), 'Could not refresh the offer');
    check(!actOnRiverLead(base,'lookout',alternate.id), 'Replayed signal');
    const waiting = reload(base);
    check(watch(waiting).signalerId === alternate.id && watch(waiting).seekerId === offered.id,
      'Signaler confused with seeker');
    check(waiting.pawns.every((p,i) => p.rest === cost[i] - (p.id === alternate.id ? 12 : 0)), 'Wrong signal cost');
    check(person(waiting,alternate.id).memories?.some(m => m.kind === 'river_light' &&
      m.summary.includes(alternate.name) && m.summary.includes('flare')), 'Signal remembered by wrong person');
    waiting.gameTime = watch(waiting).replyAt + 1;
    tick(waiting);
    check(watch(waiting).phase === 'answered' && watch(waiting).witnessId === alternate.id, 'Unexpected reply witness');
    const before = waiting.resources.meal;
    const trail = copy(waiting);
    trail.colonyId += '-trail';
    const unavailable = copy(waiting);
    unavailable.resources.meal = 1;
    check(!settleRiverLight(unavailable,'welcomed') && unavailable.resources.meal === 1, 'Spent unavailable provisions');
    check(settleRiverLight(waiting,'welcomed') && !settleRiverLight(waiting,'welcomed'), 'Invitation not one-shot');
    const pending = reload(waiting);
    check(pending.resources.meal === before-2 && watch(pending).reunion === 'searching', 'Meal deposit or search lost');
    check(medic(waiting).path.length && !seeker(pending).memories?.some(m => m.otherId === medic(pending).id),
      'Invitation instantly delivered a reunion');

    // Move just the greeter and visitor together. The person who came
    // looking is on a different tile and must walk there first.
    atCamp(pending,host(pending));
    atCamp(pending,medic(pending));
    atCamp(pending,seeker(pending),-4);
    const original = copy(pending);
    tick(pending);
    check(watch(pending).welcome === 'met' && mutual(pending,host(pending),medic(pending),25), 'Host missed greeting');
    check(watch(pending).reunion === 'searching' && mutual(pending,seeker(pending),medic(pending),0),
      'Remote meeting awarded an opinion');
    check(seeker(pending).job.targetId === medic(pending).id && seeker(pending).path.length,
      'Idle seeker did not walk to the medic');
    const walking = reload(pending);
    walking.speed = 1;
    medic(walking).idleWaitUntil = walking.gameTime + 10;
    for (let i = 0; i < 100 && watch(walking).reunion === 'searching'; i++) stepSimulation(walking,.1);
    check(watch(walking).reunion === 'met' &&
      Math.hypot(seeker(walking).x-medic(walking).x,seeker(walking).y-medic(walking).y) <= 1.65,
      'A real walk never reached the meeting');

    for (const role of [seeker,medic]) {
      for (const condition of ['away','downed','asleep','drafted']) {
        const s = copy(original);
        atCamp(s,seeker(s));
        const p = role(s);
        if (condition === 'away') p.awayOnExpeditionId = 'trip';
        if (condition === 'downed') p.downed = true;
        if (condition === 'asleep') p.job = {type:'sleep',label:'Sleeping'};
        if (condition === 'drafted') p.drafted = true;
        tick(s);
        check(watch(s).reunion === 'searching' && mutual(s,seeker(s),medic(s),0), 'Greeted someone '+condition);
      }
      const s = copy(original);
      const gone = role(s);
      const left = role === seeker ? medic(s) : seeker(s);
      gone.dead = true;
      tick(s);
      check(watch(s).reunion === 'lost' && left.memories?.some(m => m.otherId === gone.id &&
        m.eventId === meeting(s)+'-lost') && !answerReunion(s,true), 'Dead participant attended rounds');
    }
    const conflict = copy(original);
    atCamp(conflict,seeker(conflict));
    adjustRelation(conflict,medic(conflict).id,seeker(conflict).id,-40);
    tick(conflict);
    check(watch(conflict).reunion === 'declined' && !answerReunion(conflict,true) &&
      getRelation(conflict,medic(conflict).id,seeker(conflict).id).opinion === -40, 'Overrode a refusal');

    atCamp(pending,seeker(pending));
    pending.gameTime += 2;
    tick(pending);
    const id = meeting(pending);
    check(watch(pending).reunion === 'met' && mutual(pending,seeker(pending),medic(pending),25),
      'Seeker and medic did not form a mutual bond');
    for (const [a,b] of [[seeker(pending),medic(pending)],[medic(pending),seeker(pending)]]) {
      check(a.speechBubble && a.memories?.some(m => m.eventId === id && m.otherId === b.id),
        'Missing physical reaction or reciprocal event identity');
      check(!a.familyIds?.includes(b.id) && getRelation(pending,a.id,b.id).status === 'acquaintance',
        'Invented genealogy or romance');
    }
    seeker(pending).name = 'Lan';
    medic(pending).name = 'Ivy';
    pending.pawns.reverse();
    const met = reload(pending);
    tick(met);
    for (const [a,b] of [[seeker(met),medic(met)],[medic(met),seeker(met)]]) {
      const memories = a.memories?.filter(m => m.eventId === id);
      check(memories?.length === 1 && memories[0].summary.includes(b.name) && memories[0].otherId === b.id,
        'Rename or reload lost a perspective');
    }
    check(met.resources.meal === before - 2 && mutual(met,seeker(met),medic(met),25), 'Repaid greeting on reload');
    for (const rounds of [true,false]) {
      const branch = copy(met);
      branch.colonyId += rounds ? '-rounds' : '-space';
      check(answerReunion(branch,rounds) && !answerReunion(branch,!rounds), 'Follow-up not one-shot');
      const done = reload(branch);
      tick(done);
      check(watch(done).reunion === (rounds?'paired':'space') &&
        mutual(done,seeker(done),medic(done),rounds?28:25), 'Lost follow-up or opinion');
      check(seeker(done).priorities?.doctor === (rounds ? 1 : 2), 'Choice did not affect medical work');
      for (const p of done.pawns) if (p !== medic(done)) p.skills.medical = 4;
      const seeded = Math.random;
      Math.random = () => .05;
      const teacher = learnFromWork(done,seeker(done),'medical',1)?.mentor;
      Math.random = seeded;
      check(rounds ? teacher === medic(done) : !teacher, 'Medical tutoring ignored the choice');
    }
    const tiles = trail.firstLight!.shortcutTiles?.length ?? 0;
    const {wood,medicine} = trail.resources;
    check(settleRiverLight(trail,'trail') && !settleRiverLight(trail,'trail') &&
      (trail.firstLight!.shortcutTiles?.length ?? 0) > tiles && trail.resources.meal === before &&
      !watch(trail).friendId, 'Upriver branch recruited or charged for a visitor');
    seeker(trail).awayOnExpeditionId = 'trip';
    trail.gameTime = watch(trail).replyAt+96;
    tick(trail);
    const letterId = 'river-letter-'+seeker(trail).id;
    check(watch(trail).reunion === 'letter' && !seeker(trail).memories?.some(m => m.eventId === letterId),
      'Delivered news to an absent seeker');
    const mail = reload(trail);
    seeker(mail).awayOnExpeditionId = null;
    tick(mail);
    tick(mail);
    check(seeker(mail).memories?.filter(m => m.eventId === letterId).length === 1 &&
      mail.resources.wood === wood+12 && mail.resources.medicine === medicine+2, 'Lost letter or duplicated cargo');

    check(actOnRiverLead(sameHost,'lookout',seeker(sameHost).id), 'Cannot use seeker as host');
    sameHost.gameTime = watch(sameHost).replyAt+1;
    tick(sameHost);
    check(settleRiverLight(sameHost,'welcomed'), 'Same host invitation failed');
    atCamp(sameHost,medic(sameHost));
    tick(sameHost);
    tick(sameHost);
    check(watch(sameHost).reunion === 'met' && mutual(sameHost,seeker(sameHost),medic(sameHost),25),
      'Host and seeker were the same person but received two rewards');
    return {assertions, detail:'One flare, identity, physical reunion, refusal, grief, renamed perspectives, tutoring, upriver mail and replay-safe costs.'};
  } finally {
    Math.random = old;
  }
}
