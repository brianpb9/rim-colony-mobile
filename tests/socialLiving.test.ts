import { resolveExpression } from '../src/game/character/expressions';
import { canPair, findCompanion, normalizeBonds } from '../src/game/social/bonds';
import { learnFromWork } from '../src/game/social/learning';
import { markGridDirty } from '../src/game/colonyIndex';
import { leadership, reconcileLeadership, residents } from '../src/game/world/leadership';
import { stepLivingWorldDay } from '../src/game/world/livingWorld';
import { migrateGameState } from '../src/game/storage';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { addAlert, addThought, getShelterStatus, startEchoWorldMigration, stepSimulation } from '../src/game/engine';
import { addPawnMemory, adjustRelation, getRelation, performSocialInteraction } from '../src/game/social/social';
import { chooseUtilityJob } from '../src/game/ai/utility';
import { SECONDS_PER_DAY } from '../src/game/constants';
import type { GameState, Pawn } from '../src/game/types';

function random(seed: number) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
}

const paired = (s: GameState, a: Pawn, b: Pawn) =>
  ['lover', 'spouse'].includes(getRelation(s, a.id, b.id).status);

// A controlled encounter assay, not a survival forecast. Same map, same
// speaker schedule and healthy adults within reach at each hearth hour.
// Reverse only the candidate array; identify everyone independently of names.
function courtshipTrial(s: GameState, seed: number, reversed: boolean, heroes: boolean) {
  Math.random = random(seed);
  const crew = generateStartingCrew('crashlanded', heroes);
  for (const [i, c] of crew.entries()) {
    c.id = 'crew-' + seed + '-' + i;
    c.food = c.rest = c.joy = 100;
    c.schedule = 'standard';
    c.roles = {...c.roles};
    for (const key of Object.keys(c.roles) as (keyof Pawn['roles'])[]) c.roles[key] = false;
  }
  s.pawns = reversed ? [...crew].reverse() : crew;
  s.relationships = {};
  s.floatingTexts = [];
  const snapshots: string[] = [];
  for (let day = 1; day <= 10; day++) {
    for (let visit = 0; visit < 4; visit++) {
      s.day = day;
      s.hour = 18 + visit;
      s.gameTime = ((day - 1) + (s.hour - 7.5) / 24) * SECONDS_PER_DAY;
      for (const speaker of crew) {
        speaker.social = 15;
        speaker.job = {type:'idle',label:'Idle'};
        chooseUtilityJob(s, speaker, 20, true);
        const listener = crew.find(c => c.id === speaker.job.targetId);
        if (listener) performSocialInteraction(s, speaker, listener, addThought, () => {});
      }
    }
    if (day === 1 || day === 3 || day === 10) {
      const pair = [[0,1],[0,2],[1,2]].find(([a,b]) => paired(s,crew[a],crew[b]));
      snapshots.push(pair ? pair.join('') : '-');
    }
  }
  return snapshots;
}

export function measureCourtship(samples: number, heroes = true) {
  const counts = [1,3,10].map(day => ({day, normal:[0,0,0], reversed:[0,0,0], changed:0}));
  const old = Math.random;
  try {
    Math.random = random(12585);
    const s = createInitialGameState('Courtship');
    for (let seed = 1; seed <= samples; seed++) {
      const a = courtshipTrial(s, seed, false, heroes);
      const b = courtshipTrial(s, seed, true, heroes);
      counts.forEach((row, i) => {
        if (a[i] !== b[i]) row.changed++;
        const keys = ['01','02','12'];
        if (a[i] !== '-') row.normal[keys.indexOf(a[i])]++;
        if (b[i] !== '-') row.reversed[keys.indexOf(b[i])]++;
      });
    }
    return counts;
  } finally {
    Math.random = old;
  }
}

export function runSocialLivingTests() {
  const old = Math.random;
  let assertions = 0;
  function check(ok: unknown, message: string) {
    if (!ok) throw new Error(message);
    assertions++;
  }
  try {
    const hero = measureCourtship(1000);
    const randomCrew = measureCourtship(1000, false);
    for (const sample of [hero, randomCrew]) {
      check(sample[0].normal.every(n => !n), 'Instant couples on the first day');
      check(sample.every(row => row.changed === 0), 'Changing array order changed couples');
      check(sample[2].normal.every(n => n > 0 && n < 500), 'One slot monopolized courtship');
    }
    Math.random = random(14);
    const s = createInitialGameState('Bond tests');
    const [a,b,c] = generateStartingCrew();
    s.pawns = [a,b,c];
    s.nextEventAt = 1e6;
    s.relationships = {};
    for (const person of s.pawns) {
      person.trait = 'Kind';
      person.secretTrait = undefined;
      person.age = 24;
    }
    const meet = (day: number, offset = 0) => {
      s.gameTime = (day - 1) * SECONDS_PER_DAY + 6 + offset;
      s.day = day;
      performSocialInteraction(s,a,b,addThought,addAlert);
    };
    const partner = () => getRelation(s, a.id, b.id);
    const event = {kind:'chat' as const, otherId:b.id, eventId:'talk', opinionDelta:5, moodDelta:1, summary:'A quiet talk.'};
    addPawnMemory(s,a,event);
    addPawnMemory(s,a,event);
    check(partner().opinion === 5 && partner().sharedEvents === 1, 'One event adjusted opinion twice');
    addPawnMemory(s,b,{...event, otherId:a.id});
    check(getRelation(s,b.id,a.id).opinion === 5, 'Deduplication blocked the other perspective');
    b.mood = 20;
    meet(1);
    check(getRelation(s,b.id,a.id).opinion === 15, 'Comfort stacked with ordinary chat');
    b.mood = 76;
    s.relationships = {};
    Math.random = () => .1;
    for (let i = 0; i < 40; i++) meet(1);
    check(partner().sharedEvents === 1 && !paired(s,a,b), 'Repeated callbacks made a couple');
    const x = b.x;
    b.x += 8;
    meet(2);
    check(partner().sharedEvents === 1, 'A distant chat changed opinion');
    b.x = x;
    b.age = 17;
    check(!canPair(a,b), 'A minor was eligible');
    b.age = undefined;
    check(!canPair(a,b), 'Missing age inferred adulthood');
    b.age = 18;
    check(canPair(a,b), '18-year-old adult was ineligible');
    a.familyIds = [b.id];
    check(!canPair(a,b) && !canPair(b,a), 'One-sided family record bypass');
    b.familyIds = ['known-parent'];
    a.familyIds = ['known-parent'];
    check(!canPair(a,b), 'Shared close relative bypass');
    a.familyIds = b.familyIds = undefined;
    s.relationships = {};
    s.gameTime = 0;
    adjustRelation(s,a.id,b.id,95,true);
    meet(1); meet(2);
    check(!paired(s,a,b), 'Too few separate days together');
    const rolls = [.6, .1, .98];
    Math.random = () => rolls.shift() ?? .1;
    meet(3);
    check(!paired(s,a,b) && partner().courtship?.interested && !getRelation(s,b.id,a.id).courtship?.interested,
      'One-sided interest was accepted');
    s.relationships = JSON.parse(JSON.stringify(s.relationships));
    normalizeBonds(s);
    meet(4);
    check(!paired(s,a,b), 'Refusal cooldown was lost');
    meet(5);
    check(partner().status === 'lover', 'Mutual interest did not progress');
    for (let i = 0; i < 15; i++) meet(5,i);
    check(partner().status === 'lover', 'Married at the same meeting');
    meet(6); meet(7); meet(8);
    check(partner().status === 'lover', 'Wedding before the waiting period');
    meet(9);
    check(partner().status === 'spouse' && s.stats.weddingsHeld === 1, 'Missing reciprocal wedding');

    const copy = JSON.parse(JSON.stringify(s)) as GameState;
    const [one,two] = copy.pawns;
    one.age = 17;
    normalizeBonds(copy);
    check(!paired(copy,one,two) && !paired(copy,two,one), 'Import activated an invalid partnership');
    check(!one.familyIds && !two.familyIds, 'Import invented kin');
    const veteran = startEchoWorldMigration(s, 'Other world', [a.id,b.id]);
    check(paired(veteran,a,b) && (getRelation(veteran,a.id,b.id).courtship?.togetherSince ?? 1) < 0,
      'Veterans lost relationship duration');
    adjustRelation(veteran,a.id,b.id,-100);
    adjustRelation(veteran,a.id,b.id,-100);
    check(getRelation(veteran,a.id,b.id).status === 'ex' && getRelation(veteran,b.id,a.id).status === 'ex',
      'Separation left one person partnered');

    Math.random = random(177);
    const site = s.tiles[Math.floor(a.y)+1][Math.floor(a.x)];
    site.blueprint = {structure:'bed', progress:0, workRequired:10};
    markGridDirty(s);
    a.interruptedBuild = {type:'build', targetX:site.x, targetY:site.y};
    a.downed = true;
    a.hp = .01;
    a.bleeding = 1;
    s.speed = 1;
    stepSimulation(s,.1);
    b.mood = 92;
    check(a.dead && b.mourning?.otherId === a.id && resolveExpression(b) === 'sad', 'Excited immediately after loss');
    check(b.memories?.some(m => m.kind === 'wedding') && b.memories.some(m => m.kind === 'witnessed_death'),
      'Marriage history or loss missing');
    check(!b.thoughts.some(t => t.id.startsWith('wedding_') || t.id === 'lover_' + a.id), 'Live bonus after loss');
    const later = JSON.parse(JSON.stringify(s)) as GameState;
    later.gameTime += 999;
    for (let i = 0; i < 22; i++) {
      addPawnMemory(later,later.pawns[1],{kind:'chat',summary:'Hearth talk',moodDelta:0});
    }
    check(later.pawns[1].memories?.some(m => m.kind === 'wedding'), 'Routine chats erased the wedding');
    check(b.mourning?.work?.structure === 'bed', 'No record of last work');
    b.rest = 37;
    b.food = 100;
    b.social = 90;
    s.hour = 11;
    chooseUtilityJob(s,b,20,true);
    check(b.job.type === 'sleep' && b.lastDecisionTrace?.some(t => t.chosen && t.reason.includes(a.name)),
      'Grieving and exhausted partner did not recover');
    b.rest = 95;
    b.roles.builder = true;
    if (b.priorities) b.priorities.builder = 1;
    b.job = {type:'idle',label:'Idle'};
    c.job = {type:'idle',label:'Idle'};
    chooseUtilityJob(s,b,20,true);
    check(b.lastDecisionTrace?.some(t => t.jobType === 'build' && t.reason.includes(a.name)), 'Last work not considered');
    check(findCompanion(s,b,16,true)?.id === c.id, 'Sought company from the dead');

    b.skills.growing = b.skills.mining = 18;
    c.skills.growing = c.skills.mining = 10;
    b.job = {type:'idle',label:'Idle'};
    c.x = b.x+1;
    c.y = b.y;
    Math.random = () => 0;
    let lessons = 0;
    for (let i = 0; i < 80; i++) {
      s.day = 10 + Math.floor(i/40);
      s.gameTime = 10*SECONDS_PER_DAY + 3*i;
      if (learnFromWork(s,c,'growing',.12)?.mentor) lessons++;
      if (learnFromWork(s,c,'mining',.25)?.mentor) lessons++;
      if (i === 4) c.practice = JSON.parse(JSON.stringify(c.practice));
    }
    check(c.skills.growing === 12 && lessons === 2, 'Repetition or cross-skill mentorship bypass');
    s.gameTime += SECONDS_PER_DAY;
    check(!learnFromWork(s,c,'growing',1), 'Routine work bypassed mastery gate');
    b.dead = true;
    const mastered = learnFromWork(s,c,'growing',1,'winter-rice');
    check(mastered && !mastered.mentor && c.skills.growing === 13, 'Dead teacher or missing challenge');
    s.gameTime += SECONDS_PER_DAY;
    check(!learnFromWork(s,c,'growing',1,'winter-rice'), 'Same challenge granted mastery twice');
    Math.random = random(739);
    const town = createInitialGameState('Succession');
    town.pawns = generateStartingCrew();
    const newcomers = generateStartingCrew();
    const originalArray = town.pawns;
    reconcileLeadership(town);
    check(!town.mayorId && !town.mayorHistory?.length, 'Invented an office in a three-person camp');
    town.pawns.push(newcomers[0]);
    check(originalArray === town.pawns && residents(town).length === 4 && getShelterStatus(town).neededBeds === 4,
      'Roster lagged behind the bed count');
    stepLivingWorldDay(town,() => {});
    const elected = leadership(town).mayor!;
    check(elected?.isMayor && town.mayorHistory?.length === 1, 'Missing election evidence');
    town.pawns.push(newcomers[1]);
    elected.awayOnExpeditionId = 'trip';
    town.day++;
    stepLivingWorldDay(town,() => {});
    check(leadership(town).mayor?.id === elected.id && leadership(town).steward &&
      town.mayorHistory?.length === 1, 'An expedition ousted the mayor');
    elected.awayOnExpeditionId = null;
    town.pawns.pop();
    check(!leadership(town).steward, 'Steward kept the office after return');
    town.pendingSuggestion = {id:'unfinished', pawnId:elected.id,pawnName:elected.name,
      text:'A desk?',actionKind:'build_desk',createdAt:town.gameTime};
    elected.hp = .01;
    elected.bleeding = 2;
    elected.downed = true;
    town.speed = 1;
    stepSimulation(town,.1);
    check(elected.dead && !town.mayorId && !elected.isMayor && !town.pendingSuggestion,
      'Dead mayor still had duties');
    const reloaded = migrateGameState(JSON.parse(JSON.stringify(town)));
    const interim = leadership(reloaded);
    check(interim.steward && interim.last?.pawnId === elected.id &&
      interim.last.ended === 'death' && interim.last.diedDay === town.day,
      'Vacancy and steward did not survive reload');
    reloaded.day++;
    stepLivingWorldDay(reloaded,() => {});
    check(!reloaded.mayorId && reloaded.mayorHistory?.length === 1, 'Understaffed colony held an election');
    reloaded.pawns.push(newcomers[2]);
    reloaded.day++;
    stepLivingWorldDay(reloaded,() => {});
    check(reloaded.mayorId && reloaded.mayorId !== elected.id && reloaded.mayorHistory?.length === 2,
      'Succession lost the former mayor');
    delete town.mayorHistory;
    town.mayorId = elected.id;
    const recovered = migrateGameState(JSON.parse(JSON.stringify(town)));
    check(!recovered.mayorId && leadership(recovered).last?.ended === 'death' &&
      leadership(recovered).last?.electedDay == null, 'Legacy memorial invented an election date');
    const values = (rows: typeof hero) => rows.map(row => row.normal.join('/')).join(', ');
    return {assertions,detail:`D1/3/10 pairs AB/AC/BC per 1000 controlled teams. Heroes ${values(hero)}. Random ${values(randomCrew)}. No roster reversal differences.`};
  } finally {
    Math.random = old;
  }
}
