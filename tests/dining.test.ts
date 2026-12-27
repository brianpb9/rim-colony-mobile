import { createInitialGameState, suggestedMealCrew } from '../src/game/mapGen';
import { getColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import { applyToolBatch, stepSimulation, undoLastBuildBatch } from '../src/game/engine';
import { deleteSaveSlot, loadSaveSlot, saveNewColony } from '../src/game/storage';
import { diningSpots, findSites, validSite } from '../src/game/ai/projectSites';
import { planAction, planFacts, requestPlan, setPolicy, stepProjects } from '../src/game/ai/projects';
import { chooseUtilityJob } from '../src/game/ai/utility';
import { answerPromise, chooseServing, shareAPlace } from '../src/game/story/campLife';
import { getRelation } from '../src/game/social/social';
import type { Goal } from '../src/game/ai/planTypes';
import type { GameState } from '../src/game/types';

export function runDiningTests() {
  let assertions = 0;
  const check = (ok: unknown, message: string) => {
    if (!ok) throw Error(message);
    assertions++;
  };
  const fresh = () =>
    createInitialGameState('Bowls', 'temperate', 'chill', 'crashlanded', undefined, [], false, false, true);
  const plan = (s: GameState, goal: Goal = 'table') => s.autonomy!.projects.find((p) => p.goal === goal)!;
  const act = (s: GameState, action: Parameters<typeof planAction>[3], goal: Goal = 'table') => {
    const p = plan(s, goal);
    return planAction(s, p.id, p.version, action);
  };
  const run = (s: GameState, seconds: number) => {
    for (let i = 0; i < seconds * 30 && s.speed; i++) stepSimulation(s, 1 / 30);
  };
  const reload = (s: GameState) => {
    check(saveNewColony(s).ok, 'Save the dining project');
    const copy = loadSaveSlot(s.colonyId!)!;
    deleteSaveSlot(s.colonyId!);
    check(!!copy?.autonomy, 'Load the dining project');
    return copy;
  };
  const count = (s: GameState) =>
    (getColonyIndex(s).structureCounts.table ?? 0) +
    getColonyIndex(s).blueprints.filter((t) => t.blueprint?.structure === 'table').length;
  const savedRandom = Math.random;
  let seed = 323100;
  Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  try {
    let s = fresh();
    run(s, 3);
    act(s, 'approve', 'dorm');
    run(s, 48);
    const offer = plan(s);
    check(offer?.status === 'proposed' && !offer.paid && !count(s), 'Table waits for approval after dorm');
    check(
      offer.cost.wood === 15 && offer.target === 25 && offer.trees.length === 1,
      'Account for timber reserve'
    );
    const facts = planFacts(s, offer);
    check(
      facts.remaining === 20 && facts.dining && facts.dining.seats >= 2 && facts.dining.distance < 7,
      'Nearby places and cost'
    );
    check(
      offer.sites.every((t) => validSite(s, 'table', t, 16)) && offer.sites.length > 1,
      'Alternatives are accessible'
    );
    const snapshot = reload(s);
    const old = offer.version;
    const site = offer.site;
    act(s, 'move');
    planAction(s, offer.id, old, 'approve');
    check(offer.site !== site && !offer.paid && !offer.permissionId, 'Stale site cannot pay');
    act(s, 'later');
    run(s, 12);
    check(
      offer.status === 'paused' && !count(s) && s.resources.wood === 13,
      'Later leaves all timber untouched'
    );
    act(s, 'resume');
    act(s, 'approve');
    requestPlan(s, 'desk');
    check(plan(s, 'desk').status === 'blocked', 'Only one timber claim');
    s = reload(s);
    for (let i = 0; i < 1000 && !plan(s).paid; i++) stepSimulation(s, 1 / 30);
    check(plan(s).paid && count(s) === 1 && s.resources.wood === 20, 'One real tree paid the invoice');
    const approved = plan(s);
    act(s, 'approve');
    check(s.resources.wood === 20 && count(s) === 1, 'Duplicate approval cannot pay');
    const undone = structuredClone(s);
    check(
      undoLastBuildBatch(undone) === 1 && undone.resources.wood === 35,
      'Undo restores exactly one table'
    );
    run(undone, 2);
    check(
      !count(undone) && plan(undone).status === 'cancelled' && undone.resources.wood === 35,
      'No automatic repurchase after undo'
    );
    s = reload(s);
    run(s, 22);
    check(
      plan(s).id === approved.id && count(s) === 1 && s.resources.wood === 20,
      'Reload retains one paid order'
    );
    const table = getColonyIndex(s).structureTiles.table![0];
    const seats = diningSpots(s, table);
    const [a, b, w] = s.pawns.filter((p) => p.faction === 'colony');
    for (const c of [a, b, w]) {
      c.path = [];
      c.food = 8;
      c.rest = 70;
      c.job = { type: 'idle', label: 'Idle' };
    }
    check(
      chooseUtilityJob(s, a, 18, false) &&
        chooseUtilityJob(s, b, 18, false) &&
        a.job.type === 'eat' &&
        b.job.type === 'eat',
      'Both hungry workers go to eat'
    );
    const destination = (c: typeof a) => {
      const { x, y } = c.path.at(-1) ?? c;
      return Math.floor(x) + Math.floor(y) * s.width;
    };
    check(destination(a) !== destination(b) && seats.length >= 2, 'Two distinct seated destinations');
    // No fake meal, positive mood, or relationship payment during a race for the last portion.
    const empty = structuredClone(s);
    empty.resources.meal = empty.resources.raw_food = 0;
    run(empty, 5);
    check(
      !plan(empty).usedBy.length && !empty.campLife?.favors?.table,
      'Empty plate cannot unlock the result'
    );
    // A listener has to be present, awake and close to hear the offer.
    const walking = structuredClone(s);
    const walker = walking.pawns.find((c) => c.id === a.id)!;
    walker.x = table.x + 6.5;
    walker.y = table.y + 0.5;
    walker.path = [{ x: table.x + 1.5, y: table.y + 0.5 }];
    const restored = reload(walking);
    check(
      restored.pawns.find((p) => p.id === a.id)?.job.type === 'idle' && !plan(restored).usedBy.length,
      'A compact save cannot put a distant diner at a table'
    );
    const hidden = structuredClone(s);
    const crew = hidden.pawns.filter((p) => p.faction === 'colony');
    for (const c of crew) {
      c.x = seats[0].x + 0.5;
      c.y = seats[0].y + 0.5;
      c.food = 70;
      c.path = [];
    }
    crew[2].awayOnExpeditionId = 'off-map';
    shareAPlace(hidden, crew[0], table);
    check(
      hidden.campLife?.favors?.table?.witnesses.length === 0 &&
        !crew[2].memories?.some((m) => m.eventId === 'life-place-table'),
      'No distant witness'
    );
    a.x = seats[0].x + 0.5;
    a.y = seats[0].y + 0.5;
    b.x = seats[1].x + 0.5;
    b.y = seats[1].y + 0.5;
    w.x = b.x;
    w.y = b.y;
    for (const c of [a, b, w]) {
      c.food = 65;
      c.path = [];
    }
    a.rest = 44;
    b.rest = 84;
    a.job.progress = 1.49;
    const stock = s.resources.meal;
    const before = getRelation(s, a.id, b.id).opinion;
    stepSimulation(s, 1 / 30);
    const favor = s.campLife?.favors?.table;
    check(
      favor?.actor === b.id && favor.recipients[0] === a.id && favor.witnesses.includes(w.id),
      'Real participants and nearby witness'
    );
    check(
      a.rest > 48 && b.rest < 80 && s.resources.meal === stock - 1,
      'Five rest transferred, one meal eaten'
    );
    check(
      getRelation(s, a.id, b.id).opinion >= before + 4 && w.memories?.some((m) => m.eventId === favor?.id),
      'Guest and witness remember'
    );
    check(
      plan(s).usedBy[0] === a.id && table.structure?.history?.firstUserId === a.id,
      'Dining and object history require use'
    );
    b.name = 'Mara';
    s = reload(s);
    const guest = s.pawns.find((c) => c.id === a.id)!;
    const helper = s.pawns.find((c) => c.id === b.id)!;
    check(
      guest.memories?.some((m) => m.eventId === favor?.id && m.summary.includes('Mara')),
      'Story tracks a renamed helper'
    );
    const rest = guest.rest;
    shareAPlace(s, guest, table);
    check(guest.rest === rest, 'Reload cannot award the same favor twice');
    s.day++;
    guest.rest = 80;
    helper.rest = 40;
    shareAPlace(s, guest, table);
    check(
      s.campLife?.favors?.return?.cause === favor?.id && guest.rest === 75 && helper.rest === 45,
      'Return the favor on a later day'
    );
    const branch = reload(snapshot);
    const fire = getColonyIndex(branch).structureTiles.campfire![0];
    fire.structure!.hp = 10;
    markGridDirty(branch);
    act(branch, 'approve');
    check(plan(branch).blocked?.includes('Repair') && !count(branch), 'Urgent repairs precede dining');
    const manual = structuredClone(snapshot);
    manual.resources.wood = 40;
    applyToolBatch(manual, [plan(manual).site!], { category: 'build', structure: 'table' });
    act(manual, 'approve');
    check(count(manual) === 1 && manual.resources.wood === 25, 'Manual placement wins a race with approval');
    const closed = fresh();
    const at = findSites(closed, 'table', 16)[0];
    for (const other of diningSpots(closed, at).slice(1)) other.natural = 'rock';
    markGridDirty(closed);
    check(!validSite(closed, 'table', at, 16), 'Reject a table with only one place');
    const tale = createInitialGameState(
      'Promise',
      'temperate',
      'chill',
      'crashlanded',
      suggestedMealCrew(),
      [],
      false,
      false,
      false,
      true
    );
    for (let i = 0; i < 600 && tale.campLife?.arc?.stage !== 'decide'; i++) stepSimulation(tale, 0.05);
    check(chooseServing(tale, 'give'), 'Last Meal decision');
    for (let i = 0; i < 800 && tale.campLife?.arc?.stage !== 'promise'; i++) stepSimulation(tale, 0.05);
    check(!answerPromise(tale, 'approve') && count(tale) === 1, 'Kitchen promise buys one table');
    setPolicy(tale, { mode: 'delegate' });
    run(tale, 45);
    requestPlan(tale, 'table');
    check(count(tale) === 1 && !plan(tale), 'Promise and planner reuse the same object');
    const d = fresh();
    setPolicy(d, { mode: 'delegate' });
    run(d, 195);
    check(
      getColonyIndex(d).shelteredBeds === 3 &&
        !!getColonyIndex(d).structureCounts.research_bench &&
        plan(d)?.usedBy.length === 3 &&
        count(d) === 1,
      'Delegate reaches actual shared dining without scripts'
    );
    const cold = fresh();
    cold.biome = 'tundra';
    cold.resources.wood = 0;
    const hearth = getColonyIndex(cold).structureTiles.campfire![0];
    for (const row of cold.tiles)
      for (const t of row)
        if (t.natural === 'tree' && Math.hypot(t.x - hearth.x, t.y - hearth.y) < 7) t.natural = 'none';
    markGridDirty(cold);
    requestPlan(cold, 'table');
    check(plan(cold).blocked?.includes('warm') && !plan(cold).trees.length, 'Defer a long walk in the cold');
    cold.biome = 'temperate';
    cold.gameTime = 6;
    stepProjects(cold);
    check(plan(cold).status === 'proposed' && !!plan(cold).trees.length, 'Retry once the weather improves');
    const frozen = fresh();
    frozen.biome = 'tundra';
    const oldFire = getColonyIndex(frozen).structureTiles.campfire![0];
    oldFire.structure = undefined;
    markGridDirty(frozen);
    setPolicy(frozen, { mode: 'delegate' });
    frozen.gameTime = 3;
    stepProjects(frozen);
    check(
      plan(frozen, 'campfire')?.paid && frozen.resources.wood === 118,
      'Rebuild a missing hearth with available wood'
    );
    const grid = fresh();
    setPolicy(grid, { mode: 'manual' });
    requestPlan(grid, 'solar_panel');
    check(plan(grid, 'solar_panel').blocked?.includes('Electricity'), 'Power respects technology');
    grid.research.unlocked.electricity = true;
    grid.gameTime = 7;
    stepProjects(grid);
    act(grid, 'approve', 'solar_panel');
    check(grid.resources.wood === 120 && grid.resources.steel === 55, 'Solar price paid');
    run(grid, 15);
    const steel = grid.resources.steel;
    requestPlan(grid, 'battery');
    act(grid, 'approve', 'battery');
    check(grid.resources.steel === steel - 18 && plan(grid, 'battery').paid, 'Battery uses real stock');
    grid.resources.stone = 0;
    requestPlan(grid, 'sandbag');
    check(plan(grid, 'sandbag').blocked?.includes('stone'), 'No free cover');
    const field = fresh();
    for (const t of getColonyIndex(field).growTiles) t.zone = 'none';
    markGridDirty(field);
    requestPlan(field, 'farm');
    act(field, 'approve', 'farm');
    check(
      getColonyIndex(field).growTiles.length === 4 && field.resources.wood === 130,
      'Four new rice spots, no free food'
    );
    return {
      assertions,
      detail:
        'Dorm to shared meals, cost and site changes, promise reuse, undo, cold, repairs, solar and farm, witnessed help returned after reloading.',
    };
  } finally {
    Math.random = savedRandom;
  }
}
