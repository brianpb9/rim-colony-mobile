import { createInitialGameState, suggestedMealCrew } from '../src/game/mapGen';
import { getColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import { resolveColonistSuggestion, stepSimulation } from '../src/game/engine';
import { stepCampLife, chooseServing, answerPromise, brokenWall, type MealArc } from '../src/game/story/campLife';
import { answerCouncil, assessAppliance, reviewCouncil } from '../src/game/ai/council';
import { getExpeditionTravelEstimate, launchExpedition } from '../src/game/world/livingWorld';
import { adjustRelation } from '../src/game/social/social';
import { setPolicy } from '../src/game/ai/projects';
import { STRUCTURES } from '../src/game/constants';
import { saveGame, loadSaveSlot, exportSaveJson, importSaveJson } from '../src/game/storage';
import type { GameState, StructureType } from '../src/game/types';

function opening(biome: GameState['biome'] = 'temperate') {
  return createInitialGameState(
    'Woodsmoke',
    biome,
    'chill',
    'crashlanded',
    suggestedMealCrew(),
    [],
    false,
    false,
    false,
    true
  );
}
const arc = (s: GameState) => s.campLife!.arc!;
const find = (s: GameState, id: string) => s.pawns.find((p) => p.id === id)!;
const copy = (s: GameState) => structuredClone(s);
function reload(s: GameState) {
  if (!saveGame(s).ok) throw Error('Save failed');
  const r = loadSaveSlot(s.colonyId!);
  if (!r) throw Error('Load failed');
  return r;
}
function advance(s: GameState, stage: MealArc['stage'], limit = 600) {
  for (let i = 0; i < limit && arc(s).stage !== stage && s.speed; i++) stepSimulation(s, 0.05);
  if (arc(s).stage !== stage)
    throw Error(
      stage + ' timed out. ' + JSON.stringify(arc(s)) + ' ' + s.pawns.slice(0, 3).map((p) => p.job.label)
    );
}
function put(s: GameState, x: number, y: number, type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>) {
  const hp = STRUCTURES[type].maxHp;
  s.tiles[y][x].structure = { type, hp, maxHp: hp };
  markGridDirty(s);
}

export function runCampLifeTests() {
  let assertions = 0;
  function check(ok: unknown, msg: string): asserts ok {
    if (!ok) throw Error(msg);
    assertions++;
  }
  localStorage.clear();
  const log: string[] = [];
  const start = reload(opening());
  check(Number(start.resources.raw_food) === 2 && Number(start.resources.meal) === 0, 'Wrong supplies');
  advance(start, 'decide');
  check(
    start.resources.raw_food === 0 && start.resources.meal === 1 && start.stats.mealsCooked === 1,
    'Cooking not paid once'
  );
  const shared = reload(start);
  for (const choice of ['give', 'split', 'watch'] as const) {
    let s = copy(shared);
    s.colonyId += '-' + choice;
    const { cook, patient, guard, id } = arc(s);
    const mentor = find(s, patient),
      scout = find(s, guard);
    const food = [mentor.food, scout.food],
      injury = mentor.hp;
    check(chooseServing(s, choice) && !chooseServing(s, 'give'), 'Serving committed twice');
    check(s.resources.meal === 1, 'Meal vanished before arrival');
    s = reload(s);
    advance(s, 'recover');
    check(s.resources.meal === 0 && find(s, patient).hp === injury, 'Meal healed an injury or stock mismatch');
    const event = s.campLife!.facts.find((f) => f.id === id + '-served');
    const recipients = choice === 'give' ? [patient] : choice === 'watch' ? [guard] : [patient, guard];
    check(
      event?.actor === cook &&
        event.recipients.join() === recipients.join() &&
        event.when >= arc(s).started &&
        event.items?.meal === -1 &&
        !!event.cause &&
        Number.isFinite(event.at.x),
      'Missing provenance'
    );
    for (const [i, person] of [patient, guard].entries()) {
      const expected = Math.min(100, food[i] + (recipients.includes(person) ? 74 / recipients.length : 0));
      check(Math.abs(find(s, person).food - expected) < 1.4, 'Wrong nutrition for ' + choice);
      if (recipients.includes(person))
        check(
          find(s, person).memories?.some((m) => m.eventId === event.id && m.otherId === cook),
          'Eater forgot'
        );
    }
    find(s, cook).name = 'Indigo';
    s = reload(s);
    check(
      find(s, recipients[0]).memories?.some((m) => m.eventId === event.id && m.summary.includes('Indigo')),
      'Name lost'
    );
    advance(s, 'promise');
    check(arc(s).owner === recipients[0], 'Wrong maker');
    const before = s.resources.wood;
    if (choice === 'give') {
      const delayed = copy(s);
      delayed.colonyId += '-delay';
      check(
        !answerPromise(delayed, 'later') && arc(reload(delayed)).hidden && delayed.resources.wood === before,
        'Delay spent wood'
      );
      const defend = copy(s);
      check(!answerPromise(defend, 'defend') && defend.resources.wood === before, 'Repair cost');
      advance(defend, 'complete');
      check(
        !brokenWall(defend, arc(defend)) && !getColonyIndex(defend).structureCounts.table,
        'Defense outcome missing'
      );
      const guarded = copy(s);
      guarded.resources.wood = 1;
      check(!!answerPromise(guarded, 'approve') && guarded.resources.wood === 1, 'Overspent reserve');
      const existing = copy(s);
      put(existing, arc(s).site!.x, arc(s).site!.y, 'table');
      check(
        !answerPromise(existing, 'approve') && arc(existing).work === 'meal' && existing.resources.wood === before,
        'Duplicate kitchen'
      );
      for (const heard of [true, false]) {
        const orphan = copy(s);
        adjustRelation(orphan, guard, patient, 65);
        arc(orphan).witnessIds = heard ? [guard] : [];
        find(orphan, patient).dead = true;
        orphan.gameTime++;
        stepCampLife(orphan);
        check(
          heard ? arc(orphan).successor === guard : arc(orphan).stage === 'released',
          'Successor needs evidence'
        );
      }
    }
    const error = answerPromise(s, 'approve');
    check(!error && !!answerPromise(s, 'approve'), 'Invalid confirmation ' + error);
    check(s.resources.wood === before - (choice === 'give' ? STRUCTURES.table.cost.wood! : 0), 'Wrong invoice');
    s = reload(s);
    if (choice === 'watch') {
      const node = s.worldNodes!.find((n) => n.discovered && !n.resolved)!;
      check(
        arc(s).watchBonus && !launchExpedition(s, node.id, [], () => {}) && arc(s).watchBonus,
        'Invalid trip charged watch'
      );
      const ordinary = getExpeditionTravelEstimate(node.distanceDays);
      check(
        launchExpedition(s, node.id, [guard], () => {}),
        'Launch failed'
      );
      const trip = s.activeExpeditions![0];
      check(
        !arc(s).watchBonus &&
          Math.abs(trip.arrivesAt - s.gameTime - ordinary.outboundSec * 0.8) < 0.001 &&
          !node.resolved,
        'Trip or loot mismatch'
      );
    }
    advance(s, 'complete', 1200);
    const a = arc(s);
    if (choice === 'give')
      check(s.tiles[a.site!.y][a.site!.x].structure?.type === 'table', 'No table at paid site');
    if (choice === 'split')
      check(
        new Set(a.relieved).size === 2 && s.campLife!.facts.filter((e) => e.outcome === 'relief').length === 2,
        'No kitchen shift'
      );
    check(
      s.campLife!.facts.filter((e) => e.outcome === choice).length === 1 &&
        s.campLife!.facts.some((e) => e.id === id + '-kept'),
      'Lost outcome'
    );
    check(saveGame(s).ok, 'Could not archive');
    const file = exportSaveJson(s.colonyId!);
    localStorage.clear();
    check(
      file && importSaveJson(file).ok && arc(loadSaveSlot(s.colonyId!)!).stage === 'complete',
      'Import lost outcome'
    );
    log.push(choice + ' → ' + a.work + ' ' + s.gameTime.toFixed(1) + 's');
  }
  const privateMeal = copy(shared);
  const far = find(privateMeal, arc(privateMeal).guard);
  far.x = 4.5;
  far.y = 3.5;
  chooseServing(privateMeal, 'give');
  advance(privateMeal, 'recover');
  check(!far.memories?.some((m) => m.eventId === arc(privateMeal).id + '-served'), 'Gossip without a witness');
  const blocked = copy(shared);
  const chef = find(blocked, arc(blocked).cook);
  chef.drafted = true;
  chooseServing(blocked, 'give');
  blocked.gameTime += 3;
  stepCampLife(blocked);
  check(arc(blocked).stage === 'deliver' && blocked.resources.meal === 1 && chef.drafted, 'Manual override broken');
  blocked.gameTime += 33;
  stepCampLife(blocked);
  check(arc(blocked).stage === 'released' && blocked.resources.meal === 1, 'Interrupted meal was lost');
  for (const biome of ['temperate', 'desert', 'tundra'] as const)
    for (const speed of [1, 3] as const) {
      const fresh = opening(biome);
      fresh.speed = speed;
      advance(fresh, 'decide');
      check(!!arc(fresh).wall && fresh.stats.mealsCooked === 1, 'Opening failed on ' + biome);
    }
  return { assertions, detail: log.join(', ') + ' · repeated save/load, export, defense, succession, 3 biomes' };
}

export function runCouncilTests() {
  let assertions = 0;
  function check(ok: unknown, msg: string): asserts ok {
    if (!ok) throw Error(msg);
    assertions++;
  }
  const s = createInitialGameState('Thaw', 'temperate', 'chill', 'crashlanded', undefined, [], false, false, true);
  const speaker = s.pawns[1];
  s.pendingSuggestion = {
    id: 'freeze',
    pawnId: speaker.id,
    pawnName: speaker.name,
    createdAt: 0,
    text: 'Cool storage',
    actionKind: 'build_cooler',
  };
  const stock = s.resources.steel;
  check(resolveColonistSuggestion(s, true) && !resolveColonistSuggestion(s, true), 'Duplicate support');
  check(
    !speaker.thoughts.some((t) => t.id === 'listened_to') && s.resources.steel === stock,
    'Approval bonus or spend'
  );
  check(s.civicIdea?.reason.includes('Electricity') && s.civicIdea.reason.includes('solar'), 'Missing constraints');
  const r = reload(s),
    idea = r.civicIdea!;
  check(!answerCouncil(r, idea.id, 'approve') && idea.stage === 'supported', 'Unpowered approval');
  const death = copy(r);
  death.pawns[0].dead = death.pawns[1].dead = true;
  check(assessAppliance(death, death.civicIdea!).lossCount === 2, 'No staffing review');
  const cx = r.width / 2,
    cy = r.height / 2;
  for (let y = cy - 7; y <= cy + 5; y++)
    for (let x = cx - 7; x <= cx + 7; x++) {
      Object.assign(r.tiles[y][x], {
        terrain: 'grass',
        natural: 'none',
        zone: 'none',
        designation: 'none',
        structure: null,
        blueprint: null,
      });
      if (
        x >= cx + 1 &&
        x <= cx + 6 &&
        y >= cy - 3 &&
        y <= cy + 2 &&
        (x === cx + 1 || x === cx + 6 || y === cy - 3 || y === cy + 2)
      )
        put(r, x, y, x === cx + 1 && y === cy ? 'door' : 'wood_wall');
    }
  r.research.unlocked.electricity = true;
  r.hour = 9;
  put(r, cx - 4, cy, 'research_bench');
  put(r, cx - 3, cy, 'solar_panel');
  for (let i = 0; i < 4; i++) put(r, cx - 5, cy + i, 'battery');
  const ready = assessAppliance(r, idea);
  check(
    !ready.problems.length && ready.grid.demand === 80 && ready.demand === 190 && ready.site,
    'Unexpected blockers ' + ready.problems
  );
  const { x, y } = ready.site;
  check(!answerCouncil(r, idea.id, 'approve', x + 1, y), 'Moved without approval');
  check(
    answerCouncil(r, idea.id, 'approve', x, y) && !answerCouncil(r, idea.id, 'approve', x, y),
    'Approved twice'
  );
  check(
    r.resources.steel === stock - 18 && r.tiles[y][x].blueprint?.projectId === 'freeze',
    'Not charged correctly'
  );
  const built = reload(r);
  for (let i = 0; i < 1000 && !built.tiles[y][x].structure; i++) stepSimulation(built, 0.05);
  built.gameTime += 4;
  reviewCouncil(built);
  check(built.tiles[y][x].structure?.type === 'cooler' && built.civicIdea?.stage === 'built', 'No physical cooler');
  return {
    assertions,
    detail: 'Idea persisted without mood or payment. 80 → 190 W, 18 steel once, one verified cooler.',
  };
}

// Same three choices on copies of each starting world, with immediate approval.
// This measures simulation time for the first story only, never player time or survival.
export function runCampMatrix() {
  let seed = 36712;
  const prev = Math.random;
  Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const times: number[] = [];
  try {
    for (let iter = 0; iter < 6; iter++)
      for (const biome of ['temperate', 'tundra', 'desert'] as const)
        for (const mode of ['manual', 'ask', 'delegate'] as const) {
          const initial = createInitialGameState(
            'F',
            biome,
            iter % 2 ? 'classic' : 'chill',
            'crashlanded',
            suggestedMealCrew(),
            [],
            false,
            false,
            false,
            true
          );
          setPolicy(initial, { mode });
          initial.speed = iter % 2 ? 3 : 1;
          for (const choice of ['give', 'split', 'watch'] as const) {
            const s = copy(initial),
              a = arc(s);
            let reason = '';
            for (let i = 0; i < 1900 && s.gameTime < 80 && s.speed; i++) {
              stepSimulation(s, 0.05);
              if (a.stage === 'decide') chooseServing(s, choice);
              if (a.stage === 'promise') reason = answerPromise(s, 'approve');
              if (a.stage === 'work' && a.watchBonus)
                launchExpedition(
                  s,
                  s.worldNodes!.find((n) => n.discovered && !n.resolved)!.id,
                  [a.guard],
                  () => {}
                );
              if (a.stage === 'complete' || a.stage === 'released') break;
            }
            if (a.stage !== 'complete')
              throw Error([biome, mode, iter, choice, s.gameTime, a.stage, reason || a.reason].join(' '));
            times.push(s.gameTime);
          }
        }
    times.sort((a, b) => a - b);
    const median = (times[times.length / 2] + times[times.length / 2 - 1]) / 2;
    return {
      assertions: times.length,
      detail:
        '54 openings × 3 choices. Median ' +
        median.toFixed(2) +
        's (' +
        times[0].toFixed(2) +
        '–' +
        times.at(-1)!.toFixed(2) +
        's). Immediate responses, simulated seconds only.',
    };
  } finally {
    Math.random = prev;
  }
}
