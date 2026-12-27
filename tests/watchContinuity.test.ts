import { getColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import { professions, trainCandidate } from '../src/game/crew';
import { stepSimulation } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew, suggestedMealCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { getRelation } from '../src/game/social/social';
import { learnFromWork } from '../src/game/social/learning';
import { deleteSaveSlot, loadSaveSlot, saveNewColony } from '../src/game/storage';
import { shareAPlace, refreshMemoryNames } from '../src/game/story/campLife';
import { startHandsFree } from '../src/game/ai/living';
import { projectNames, type Goal } from '../src/game/ai/planTypes';
import { foodOutlook, harvestWindow, provisionPriority } from '../src/game/ai/provisions';
import { stepLivingWorldDay } from '../src/game/world/livingWorld';
import { electMayor, leadership } from '../src/game/world/leadership';
import type { GameState, Pawn } from '../src/game/types';

const people = (s: GameState) => s.pawns.filter((c) => c.faction === 'colony');
function fresh(crew = generateStartingCrew('crashlanded', true), lastMeal = false) {
  return createInitialGameState(
    'In good company',
    'temperate',
    'chill',
    'crashlanded',
    crew,
    [],
    false,
    false,
    !lastMeal,
    lastMeal
  );
}

function run(s: GameState, seconds: number) {
  for (let i = 0; i < seconds * 30 && s.speed && !s.gameOver; i++) stepSimulation(s, 1 / 30);
}

function sendAway(s: GameState, c: Pawn, seconds: number) {
  const id = 'return-' + c.id;
  c.awayOnExpeditionId = id;
  s.activeExpeditions = [
    {
      id,
      nodeId: 'qa-ridge',
      nodeName: 'Low Ridge',
      pawnIds: [c.id],
      departedAt: s.gameTime - 40,
      arrivesAt: s.gameTime - 20,
      returnsAt: s.gameTime + seconds,
      status: 'returning',
    },
  ];
}

// No hostiles, visitors, animals, dog, or background gathering in these
// controlled cases. The simulator owns the roster after the initial setup.
function quiet(s: GameState) {
  s.pawns = people(s);
  s.nextEventAt = 99999;
  s.groundItems = [];
  markGridDirty(s);
}
function kitchen() {
  const s = fresh();
  quiet(s);
  for (const goal of Object.keys(projectNames) as Goal[]) s.autonomy!.policy.overrides[goal] = 'manual';
  s.resources.meal = 1;
  s.resources.raw_food = 0;
  for (const row of s.tiles)
    for (const t of row) {
      t.designation = 'none';
      if (t.zone === 'grow') t.zone = 'none';
      if (t.natural === 'crop_rice' || t.natural === 'berry_bush') t.natural = 'none';
    }
  const fire = getColonyIndex(s).structureTiles.campfire![0];
  const rice = s.tiles[fire.y + 1][fire.x + 2];
  Object.assign(rice, { terrain: 'rich_soil', zone: 'grow', natural: 'crop_rice', cropGrowth: 0.05 });
  for (const [i, c] of people(s).entries()) {
    c.x = fire.x + i + 0.5;
    c.y = fire.y + 1.5;
    c.roles = {
      builder: false,
      miner: false,
      doctor: false,
      hauler: false,
      researcher: false,
      cook: i === 0,
      grower: i === 1,
    };
    c.priorities = { builder: 0, miner: 0, doctor: 0, hauler: 0, researcher: 0, cook: 1, grower: 1 };
    c.skills.cooking = 8;
    c.skills.growing = 8;
    c.food = i === 2 ? 20 : 95;
    c.rest = 95;
    c.joy = 90;
    c.social = 90;
  }
  markGridDirty(s);
  return { s, x: rice.x, y: rice.y };
}

export function runWatchContinuityTests() {
  let assertions = 0;
  function check(ok: unknown, why: string) {
    if (!ok) throw Error(why);
    assertions++;
  }
  const results: string[] = [];
  const savedRandom = Math.random;
  let rng = 91713;
  Math.random = () => (rng = (Math.imul(1664525, rng) + 1013904223) >>> 0) / 4294967296;
  try {
    // RF-31 Use the real midnight hook. An expedition member remains a
    // resident but does not count as a fourth person present at camp.
    const camp = fresh();
    quiet(camp);
    const notices: string[] = [];
    const midnight = () => {
      camp.day++;
      stepLivingWorldDay(camp, (_s, title, detail) => notices.push(title + ' ' + detail));
    };
    startHandsFree(camp);
    midnight();
    check(!camp.mayorId && leadership(camp).steward, 'RF-31 three residents have a steward, not a mayor');
    run(camp, 6);
    check(
      camp.autonomy!.projects.some((p) => p.pledge?.decision) &&
        camp.living!.events.some((e) => e.kind === 'decision'),
      'RF-31 daily project decisions do not require a mayor'
    );
    const fourth = generateStartingCrew()[0];
    fourth.name = 'Brook';
    camp.pawns.push(fourth);
    sendAway(camp, fourth, 2);
    midnight();
    check(
      !camp.mayorId && leadership(camp).steward?.id !== fourth.id,
      'RF-31 a fourth away resident is not enough'
    );
    run(camp, 3);
    check(
      !fourth.awayOnExpeditionId && !camp.mayorId,
      'RF-31 returning home does not force an immediate election'
    );
    midnight();
    const elected = leadership(camp);
    check(
      elected.mayor &&
        elected.last?.mandate?.reason &&
        elected.last.mandate.backers.length &&
        notices.filter((t) => t.includes('Mayor Elected')).length === 1,
      'RF-31 four at midnight elect a mayor with recorded support and a mandate'
    );
    const mayor = elected.mayor!;
    sendAway(camp, mayor, 2);
    midnight();
    check(
      leadership(camp).steward && camp.mayorId === mayor.id && leadership(camp).history.length === 1,
      'RF-31 the steward covers an absence without opening a second term'
    );
    run(camp, 3);
    check(
      !leadership(camp).steward && camp.mayorId === mayor.id,
      'RF-31 mayor resumes on physically returning'
    );

    // RF-32 Two equal candidates, a guest, and a fourth voter. Washing up
    // is a normal social transfer. No test assigns votes or opinion.
    const ballot = fresh();
    quiet(ballot);
    ballot.pawns.push(generateStartingCrew()[0]);
    ballot.pawns.sort((a, b) => a.id.localeCompare(b.id));
    ballot.relationships = {};
    for (const [i, c] of ballot.pawns.entries()) {
      c.skills.intellectual = i < 2 ? 10 : 1;
      c.name = ['Amber', 'Ash', 'Bay', 'Fern'][i];
      c.trait = 'Careful';
      c.age = 28;
      c.x = 14.5 + i;
      c.y = 16.5;
      c.rest = 60;
      c.food = 90;
      c.memories = [];
      c.bleeding = 0;
      c.hp = c.maxHp;
    }
    for (const t of ballot.tiles[16].slice(12, 24)) {
      t.natural = 'none';
      t.terrain = 'grass';
      t.structure = null;
    }
    markGridDirty(ballot);
    for (const helperIndex of [0, 1]) {
      for (const witnessed of [false, true]) {
        const s = structuredClone(ballot);
        const [first, second, witness, guest] = s.pawns;
        const helper = s.pawns[helperIndex];
        const absent = s.pawns[1 - helperIndex];
        helper.x = 16.5;
        helper.rest = 95;
        absent.x = 12.5;
        witness.x = witnessed ? 15.5 : 22.5;
        guest.x = 17.5;
        shareAPlace(s, guest);
        const receipt = s.campLife?.favors?.hearth;
        check(
          receipt?.actor === helper.id && receipt.witnesses.includes(witness.id) === witnessed,
          'RF-32 actual sight lines determine who witnessed a service'
        );
        check(
          getRelation(s, witness.id, helper.id).opinion === (witnessed ? 1 : 0) &&
            getRelation(s, absent.id, helper.id).opinion === 0,
          'RF-32 private evidence does not propagate to other ballots'
        );
        // Normalize positions and reverse the display names before the vote.
        for (const c of s.pawns) c.x = 16.5;
        [first.name, second.name] = [second.name, first.name];
        refreshMemoryNames(s);
        const reversed = structuredClone(s);
        reversed.pawns.reverse();
        const winner = electMayor(s, s.pawns);
        const afterReverse = electMayor(reversed, reversed.pawns);
        check(
          winner && winner.id === afterReverse?.id,
          'RF-32 neutral voters break ties independently of roster order'
        );
        const originalVotes = leadership(s).last?.mandate?.backers.slice().sort();
        const reversedVotes = leadership(reversed).last?.mandate?.backers.slice().sort();
        check(
          originalVotes?.join('|') === reversedVotes?.join('|'),
          'RF-32 ballot support survives reversing equally qualified candidates'
        );
        check(
          winner?.id === (witnessed ? helper : first).id,
          'RF-32 seeing the second candidate help changes a tied election'
        );
        const backers = leadership(s).last?.mandate?.backers;
        check(
          backers?.includes(witness.id) && (!witnessed || backers.includes(guest.id)),
          'RF-32 capture the source of support'
        );
      }
    }

    // RF-33 Change just one variable per branch. Cooking consumes exactly
    // two raw units per serving. No food is conjured by changing a role.
    const { s: initial, x, y } = kitchen();
    startHandsFree(initial);
    run(initial, 5);
    check(
      initial.resources.meal === 0 &&
        initial.resources.raw_food === 0 &&
        initial.pantry?.used === 1 &&
        people(initial)[2].thoughts.some((t) => t.id === 'ate_meal') &&
        initial.tiles[y][x].cropGrowth < 1,
      'RF-33 the last stored meal was genuinely consumed before the rice ripened'
    );
    const stock = structuredClone(initial);
    stock.tiles[y][x].cropGrowth = 1;
    const early = structuredClone(initial);
    const nobody = structuredClone(stock);
    people(nobody)[0].roles.cook = false;
    const soon = structuredClone(stock);
    const late = structuredClone(stock);
    sendAway(soon, people(soon)[0], 3);
    sendAway(late, people(late)[0], 60);
    const raw = structuredClone(early);
    raw.resources.raw_food = 6;
    const blocked = structuredClone(raw);
    people(blocked)[0].roles.cook = false;
    check(
      foodOutlook(stock).possible === 0 &&
        foodOutlook(early).possible === 0 &&
        foodOutlook(raw).possible === 3 &&
        foodOutlook(blocked).possible === 0,
      'RF-33 projected meals exclude ungathered crops and require actual cooking capacity'
    );
    const green=structuredClone(raw), ripe=structuredClone(raw);
    ripe.tiles[y][x].cropGrowth=1;
    for (const s of [green,ripe,soon,late]) startHandsFree(s);
    check(harvestWindow(green,people(green)[0])==='later' && harvestWindow(ripe,people(ripe)[0])==='ripe' &&
      provisionPriority(green,people(green)[0],'cook')>provisionPriority(ripe,people(ripe)[0],'cook'),
      'RF-33 an impending gap must change preparation, not credit a future crop');
    check(foodOutlook(soon).returning===1 && foodOutlook(late).returning===0 &&
      foodOutlook(soon).cooks.length===0 && foodOutlook(soon).possible===0 &&
      provisionPriority(soon,people(soon)[1],'harvest')>provisionPriority(late,people(late)[1],'harvest'),
      'RF-33 returning cook affects harvesting without crediting off-map work');
    for (const s of [stock, early, nobody, soon, late, raw, blocked]) {
      startHandsFree(s);
      run(s, 15);
    }
    check(
      raw.resources.meal === 3 &&
        raw.resources.raw_food === 0 &&
        blocked.resources.raw_food === 6 &&
        blocked.resources.meal === 0,
      'RF-33 a stocked kitchen needs actual cook capacity, no extra harvest'
    );
    const servings = [stock, early, nobody, soon, late].map((s) => s.resources.meal);
    results.push('mature/green/unassigned/early/late ' + servings.join('/'));
    check(
      stock.resources.meal > 0 && early.resources.meal === 0 && early.resources.raw_food === 0,
      'RF-33 maturity changes actual meals: ' + servings
    );
    check(
      nobody.resources.meal === 0 && nobody.resources.raw_food === 6 && foodOutlook(nobody).capacity === 0,
      'RF-33 harvesting alone preserves raw ingredients'
    );
    check(
      soon.resources.meal > 0 &&
        late.resources.meal === 0 &&
        late.resources.raw_food === 6 &&
        foodOutlook(soon).capacity > 0 &&
        foodOutlook(late).capacity === 0,
      'RF-33 returning cook creates real meals only after arrival: ' + servings
    );
    check(
      soon.living!.events.filter((e) => e.choice === 'cook').every((e) => e.sim >= initial.gameTime + 3) &&
        !late.living!.events.some((e) => e.choice === 'cook'),
      'RF-33 no cooking while the assigned worker is away'
    );
    for (const s of [stock, nobody, soon, late]) {
      check(
        s.resources.raw_food + 2 * s.resources.meal === 6 && s.stats.mealsCooked === s.resources.meal,
        'RF-33 conserved the harvest across every branch'
      );
      const outputs = s.living!.events.filter((e) => e.kind === 'effect' && e.action === 'provision');
      check(
        outputs.some((e) => e.target === 'raw_food' && e.before === '0' && e.after === '6') &&
          outputs.some((e) => e.target === 'meal') === s.resources.meal > 0,
        'RF-33 receipts track actual shifts and quantities'
      );
    }

    // RF-36 Identical edited crew including mentor IDs, different starts.
    const crew = suggestedMealCrew();
    crew[0].name = 'Mira';
    crew[1].name = 'Sol';
    for (const last of [false, true]) {
      const s = fresh(structuredClone(crew), last);
      const [student, teacher] = people(s);
      check(
        Boolean(s.campLife?.arc) === last && student.origin?.mentorId === teacher.id,
        'RF-36 keep authored history with or without special supper'
      );
      check(saveNewColony(s).ok, 'RF-36 save both starts');
      const restored = loadSaveSlot(s.colonyId!)!;
      deleteSaveSlot(s.colonyId!);
      const [a, b] = people(restored);
      check(
        getRelation(restored, a.id, b.id).opinion === 8 && getRelation(restored, b.id, a.id).opinion === 6,
        'RF-36 only one opinion adjustment in each direction after compact reload'
      );
      check(
        a.memories?.filter((m) => m.otherId === b.id && m.eventId?.includes('mentor')).length === 1 &&
          b.memories?.filter((m) => m.otherId === a.id && m.eventId?.includes('mentor')).length === 1,
        'RF-36 duplicate scene and background memories are suppressed'
      );
      // The authored mentor is actually preferred over a more skilled third
      // teacher. Fix the random draw, leave the trainer selection untouched.
      people(restored)[2].skills.cooking = 13;
      const away = structuredClone(restored);
      const [studentAtHome, teacherAway, substitute] = people(away);
      sendAway(away, teacherAway, 60);
      const learned = runWithClock({ rng: 17, remainder: 0, sequence: 0 }, () =>
        learnFromWork(restored, a, 'cooking', 1)
      );
      check(learned?.mentor?.id === b.id, 'RF-36 proximity and the named mentor matter in real practice');
      const replacement = runWithClock({ rng: 17, remainder: 0, sequence: 0 }, () =>
        learnFromWork(away, studentAtHome, 'cooking', 1)
      );
      check(
        replacement?.mentor?.id === substitute.id && studentAtHome.origin?.mentorId === teacherAway.id,
        'RF-36 an absent mentor cannot teach at a distance or lose the historical link'
      );
    }

    // RF-37 A solo start without visitors or an animal to converse with.
    const single = createInitialGameState(
      'Solo',
      'temperate',
      'chill',
      'rich_explorer',
      generateStartingCrew('rich_explorer'),
      [],
      false,
      false,
      true
    );
    quiet(single);
    startHandsFree(single);
    run(single, 160);
    const founder = people(single)[0];
    const solo = single.living?.events ?? [];
    check(
      people(single).length === 1 &&
        solo.some((e) => e.kind === 'decision') &&
        solo.some((e) => e.kind === 'effect'),
      'RF-37 a single founder initiates and completes independent actions'
    );
    check(
      solo.every(
        (e) => e.actor === founder.id && !e.other && !e.debate && e.knownBy?.every((id) => id === founder.id)
      ),
      'RF-37 no invented speakers, witnesses or conversations'
    );
    results.push('solo ' + solo.filter((e) => e.kind === 'effect').length + ' effects');

    // RF-38 Repeat the peaceful start after removing the hound, then the
    // cooking assignment as well. The same people retain all other skills.
    const nonChefs = generateStartingCrew().map((p, i) =>
      trainCandidate(
        p,
        false,
        professions.find((f) => f.id === ['builder', 'grower', 'scholar'][i])!
      )
    );
    const start = fresh(nonChefs);
    quiet(start);
    for (const [i, p] of start.pawns.entries()) {
      p.name = ['Pine', 'Cedar', 'Spruce'][i];
      p.roles.cook = i === 0;
      if (p.priorities) p.priorities.cook = i === 0 ? 2 : 0;
    }
    const noCook = structuredClone(start);
    noCook.pawns[0].roles.cook = false;
    for (const world of [start, noCook]) {
      const ids = new Set(world.pawns.map((p) => p.id));
      startHandsFree(world);
      run(world, 195);
      const log = world.living!.events;
      check(
        people(world).length === 3 &&
          !world.gameOver &&
          log.every(
            (e) =>
              ids.has(e.actor) &&
              (!e.other || ids.has(e.other)) &&
              !e.plan.startsWith('play-') &&
              !e.text.includes('Rex')
          ),
        'RF-38 no absent pet, speaker or rescuer'
      );
      const collaborations = log.filter(
        (e) =>
          e.kind === 'decision' &&
          e.other &&
          e.actor !== e.other &&
          !e.plan.startsWith('cook-') &&
          log.some((o) => o.decision === e.id && o.kind === 'effect')
      );
      check(
        log.some(
          (e) =>
            e.action === 'train' && e.other && ids.has(e.other) && e.other !== e.actor && e.before !== e.after
        ),
        'RF-38 real tutoring completed between residents who are still present'
      );
      check(
        collaborations.length > 0,
        'RF-38 cooperation leads to a physical result without the dog or a designated chef'
      );
      if (world === noCook)
        check(!log.some((e) => e.choice === 'cook') && world.stats.mealsCooked === 0, 'RF-38 no hidden chef');
      results.push((world === noCook ? 'no cook ' : 'no dog ') + collaborations.length + ' collaborations');
    }
  } finally {
    Math.random = savedRandom;
  }
  return { assertions, detail: 'RF-31–33, 36–38 · witnessed votes and continuity · ' + results.join(' · ') };
}
