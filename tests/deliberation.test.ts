import { pendingRequest, requestTeaching, teachingOptions, teachingStatus } from '../src/game/ai/knowledge';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { getColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import { applyToolBatch, stepSimulation } from '../src/game/engine';
import { deleteSaveSlot, loadSaveSlot, saveNewColony } from '../src/game/storage';
import { projectNames, type Goal } from '../src/game/ai/planTypes';
import { planAction, requestPlan, setPolicy, stepProjects } from '../src/game/ai/projects';
import { emitLiving, handsFreeActive, startHandsFree, endHandsFree } from '../src/game/ai/living';
import { deliberationFor, observeCamp, pledgeHeld, learnedTimberRoute } from '../src/game/ai/deliberation';
import { safeTrees } from '../src/game/ai/projectSites';
import { stepWorkshop } from '../src/game/ai/apprentice';
import { assessAppliance } from '../src/game/ai/council';
import { isResting, tryRestAt, restJobLabel } from '../src/game/character/rest';
import { answerPromise } from '../src/game/story/campLife';
import type { GameState, Pawn } from '../src/game/types';

export function runDeliberationTests() {
  let assertions = 0;
  const check = (ok: unknown, msg: string) => {
    if (!ok) throw Error(msg);
    assertions++;
  };
  const savedRandom = Math.random;
  let seed = 91701;
  Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const fresh = () =>
    createInitialGameState(
      'By the hearth',
      'temperate',
      'chill',
      'crashlanded',
      generateStartingCrew('crashlanded', true),
      [],
      false,
      false,
      true
    );
  const clan = (s: GameState) => s.pawns.filter((c) => c.faction === 'colony');
  const project = (s: GameState, g: Goal = 'table') => s.autonomy!.projects.find((p) => p.goal === g)!;
  const count = (s: GameState) =>
    (getColonyIndex(s).structureCounts.table ?? 0) +
    getColonyIndex(s).blueprints.filter((t) => t.blueprint?.structure === 'table').length;
  const run = (s: GameState, seconds: number) => {
    for (let i = 0; i < 30 * seconds && s.speed && !s.gameOver; i++) stepSimulation(s, 1 / 30);
  };
  const close = (s: GameState, goals: Goal[]) => {
    for (const key of Object.keys(projectNames) as Goal[])
      if (!goals.includes(key)) s.autonomy!.policy.overrides[key] = 'manual';
  };
  try {
    const before = fresh();
    run(before, 3);
    check(
      !before.deliberation && !before.living?.events.length,
      'Ordinary approval play starts with no invented meetings'
    );
    const live = fresh();
    startHandsFree(live);
    run(live, 195);
    check(
      project(live)?.usedBy.length > 0 && count(live) === 1,
      'A real diner ate after the shared table opened'
    );
    const history = live.living!.events;
    const decisions = history.filter((e) => e.kind === 'decision' && e.plan.startsWith('project-'));
    check(
      decisions.length >= 3 && history.some((e) => e.action === 'share'),
      'Unassisted first roof reaches physical meals'
    );
    for (const d of decisions) {
      const f = history.find((e) => e.id === d.causes?.[0]);
      check(
        f?.knownBy?.includes(d.actor) && d.next && d.alternative,
        'Actor knows the source and weighs another choice'
      );
      if (d.debate)
        check(
          f?.knownBy?.includes(d.debate.reporter) &&
            d.debate.before !== d.choice &&
            d.debate.reporter !== d.actor,
          'A peer changed the commitment with a shared observation'
        );
    }
    for (const e of history.filter((e) => e.kind === 'effect' && e.plan.startsWith('project-'))) {
      const cause = decisions.find((d) => d.id === e.decision);
      check(
        cause && cause.plan === e.plan && cause.sim < e.sim && e.before !== e.after,
        'Proof references an earlier decision about this actual plan'
      );
    }
    const saved = JSON.stringify(live.deliberation);
    for (const c of clan(live)) check(deliberationFor(live, c)?.aim, 'A visible personal motive');
    check(saved === JSON.stringify(live.deliberation), 'Inspector cannot alter beliefs or planning');
    check(saveNewColony(live).ok, 'Save the ledger');
    const copy = loadSaveSlot(live.colonyId!)!;
    deleteSaveSlot(live.colonyId!);
    check(
      !handsFreeActive(copy) && JSON.stringify(copy.deliberation) === saved,
      'Beliefs survive reload, authority does not'
    );
    const limits = fresh();
    startHandsFree(limits);
    stepProjects(limits);
    const dorm = project(limits, 'dorm');
    const stale = dorm.version;
    const tree = dorm.marked[0];
    check(
      dorm.status === 'gathering' && dorm.approvedReserve === 10 && !!tree,
      'RF-04 initial low reserve permits one timber trip'
    );
    setPolicy(limits, { reserve: 50 });
    limits.resources.wood = 152;
    planAction(limits, dorm.id, stale, 'approve');
    check(
      !dorm.paid && limits.resources.wood === 152 && limits.tiles[tree.y][tree.x].designation === 'none',
      'RF-04 new budget releases old mark and invalidates stale approval'
    );
    stepProjects(limits);
    limits.gameTime += 1;
    stepProjects(limits);
    check(
      !dorm.paid && dorm.target === 189 && limits.resources.wood === 152,
      'RF-04 formerly sufficient stock cannot bypass a newer reserve'
    );

    const fork = fresh();
    close(fork, ['table']);
    const [cook, watch, third] = clan(fork);
    for (const [i, c] of [cook, watch, third].entries()) {
      c.name = ['Kite', 'Opal', 'Reed'][i];
      c.roles.builder = true;
      c.roles.cook = i === 0;
      if (c.priorities) c.priorities.builder = 1;
      c.skills.cooking = i === 0 ? 10 : 1;
      c.x = 19.5 + [0, 3, -1][i];
      c.y = 17.5;
      c.path = [];
      c.job = { type: 'idle', label: 'Idle' };
    }
    for (const t of fork.tiles[17].slice(17, 25)) {
      t.terrain = 'grass';
      t.natural = 'none';
      t.zone = 'none';
      t.designation = 'none';
      t.structure = null;
      t.blueprint = null;
    }
    fork.tiles[17][23].structure = { type: 'wood_wall', hp: 84, maxHp: 140 };
    fork.resources.wood = 27;
    fork.groundItems = [];
    markGridDirty(fork);
    requestPlan(fork, 'table');
    check(project(fork).proposerId === cook.id, 'The renamed cook proposed a shared table');
    const open = (s: GameState) => {
      startHandsFree(s);
      stepProjects(s);
    };
    const a = structuredClone(fork);
    open(a);
    const wall = () => a.tiles[17][23].structure!;
    const delay = a.living?.events.find((e) => e.debate?.reporter === watch.id);
    check(
      delay && project(a).pledge?.repair && a.resources.wood === 27 && !count(a),
      'RF-08 A: a local warning preserves the table budget while repairs come first'
    );
    const [aCook, aWatcher] = clan(a);
    check(
      a.deliberation!.people[aCook.id].facts.find((f) => f.subject === 'wall')?.source === 'report' &&
        a.deliberation!.people[aWatcher.id].facts.find((f) => f.subject === 'wall')?.source === 'seen',
      'The two speakers have different evidence'
    );
    run(a, 24);
    check(
      wall().hp === 140 && count(a) === 1 && a.resources.wood === 12,
      'RF-08 actual labour repairs wall then purchases table once'
    );
    check(
      a.living?.events.some((e) => e.action === 'repair' && e.decision === delay?.id),
      'Verified repair links back to the change of plan'
    );
    const b = structuredClone(fork);
    clan(b)[1].x = 17.5;
    open(b);
    check(
      !project(b).pledge?.repair && count(b) === 1 && b.resources.wood === 12,
      'RF-08 B: no impossible report from a distant observer'
    );
    const c = structuredClone(fork);
    startHandsFree(c);
    observeCamp(c);
    c.tiles[17][23].structure!.hp = 140;
    markGridDirty(c);
    stepProjects(c);
    check(!project(c).pledge?.repair && count(c) === 1, 'RF-08 C: a repaired wall supersedes a true report');
    const d = structuredClone(fork);
    d.resources.wood = 40;
    open(d);
    check(
      !project(d).pledge?.repair && count(d) === 1 && d.resources.wood === 25,
      'RF-08 D: spare hands and funds allow parallel work'
    );

    const injury = structuredClone(fork);
    const [remote, local, patient] = clan(injury);
    remote.x = 13.5;
    patient.x = 21.5;
    patient.hp = 60;
    startHandsFree(injury);
    observeCamp(injury);
    const report = (c: Pawn) => injury.deliberation!.people[c.id].facts.find((f) => f.subject === patient.id);
    check(!report(remote) && report(local)?.source === 'seen', 'RF-09 no knowledge across the map');
    remote.x = 18.5;
    patient.x = 22.5;
    observeCamp(injury);
    check(report(remote)?.source === 'report', 'A direct witness can report after walking into earshot');
    patient.hp = patient.maxHp;
    injury.gameTime += 10;
    observeCamp(injury);
    check(!report(remote), 'Reports expire without independent confirmation');

    const arc = (d.campLife ??= { version: 1, meals: [], facts: [], serial: 0 });
    arc.arc = {
      id: 'linked-pledge',
      stage: 'promise',
      cook: cook.id,
      patient: watch.id,
      guard: third.id,
      owner: watch.id,
      started: d.gameTime,
      hearth: { x: 25, y: 20 },
      choice: 'give',
    };
    check(
      !answerPromise(d, 'approve') && arc.arc.tableReceipt === project(d).id,
      'RF-05 kitchen promise adopts the existing paid receipt'
    );
    check(
      count(d) === 1 && d.resources.wood === 25 && arc.arc.site?.x === project(d).site?.x,
      'One invoice and site for two commitments'
    );
    run(d, 18);
    check(
      arc.arc.stage === 'complete' && count(d) === 1 && d.resources.wood === 25,
      'Both commitments resolve against the same physical table'
    );

    const manual = structuredClone(fork);
    applyToolBatch(manual, [project(manual).site!], { category: 'build', structure: 'table' });
    manual.pawns.reverse();
    open(manual);
    run(manual, 20);
    requestPlan(manual, 'table');
    check(
      count(manual) === 1 && manual.resources.wood === 12,
      'RF-10 renamed residents reuse the manual table'
    );
    const renamed = structuredClone(live);
    close(renamed, []);
    const originalTable = project(renamed).id;
    for (const [i, c] of clan(renamed).entries()) {
      c.name = ['Bay', 'Sage', 'Vale'][i];
      c.thoughts = [];
      c.path = [];
      c.job = { type: 'idle', label: 'Idle' };
      c.food = 20;
      c.rest = 85;
      c.idleWaitUntil = 0;
    }
    renamed.resources.meal = 6;
    open(renamed);
    requestPlan(renamed, 'table');
    run(renamed, 16);
    check(
      getColonyIndex(renamed).shelteredBeds >= 3 &&
        count(renamed) === 1 &&
        project(renamed).id === originalTable &&
        clan(renamed).some((c) => c.thoughts.some((t) => t.id === 'ate_table')),
      'RF-10 residents eat at the same table after all founders change names'
    );
    const reverse = structuredClone(fork);
    reverse.pawns.reverse();
    open(reverse);
    check(
      project(reverse).pledge?.assigned === project(a).pledge?.assigned ||
        reverse.living?.events.find((e) => e.debate)?.debate?.reporter === watch.id,
      'Stable tie break after actor reordering'
    );
    const dual = structuredClone(fork);
    dual.resources.wood = 35;
    dual.tiles[17][23].structure!.hp = 140;
    delete dual.autonomy!.policy.overrides.desk;
    requestPlan(dual, 'desk');
    const dualBack = structuredClone(dual);
    dualBack.pawns.reverse();
    dualBack.autonomy!.projects.reverse();
    for (const funds of [dual, dualBack]) {
      open(funds);
      funds.gameTime += 1;
      stepProjects(funds);
      check(
        funds.resources.wood === 20 &&
          project(funds).paid &&
          !project(funds, 'desk').paid &&
          funds.autonomy!.projects.filter((p) => p.paid).length === 1,
        'RF-06 shared meals precede the desk in both actor and queue orders'
      );
      check(
        project(funds, 'desk').status === 'gathering' && count(funds) === 1,
        'RF-06 second invoice waits for actual additional timber'
      );
    }
    check(
      project(dual).pledge!.assigned === project(dualBack).pledge!.assigned,
      'RF-06 deterministic first shift after reversal'
    );
    const closed = structuredClone(fork);
    const quoted = project(closed);
    const original = quoted.site!;
    closed.tiles[original.y][original.x].fire = 1;
    markGridDirty(closed);
    open(closed);
    check(
      !count(closed) && closed.resources.wood === 27 && !!quoted.blocked,
      'RF-07 new fire blocks unsafe placement'
    );

    closed.tiles[original.y][original.x].fire = 0;
    closed.tiles[original.y][original.x].natural = 'rock';
    closed.tiles[17][23].structure!.hp = 140;
    markGridDirty(closed);
    closed.gameTime += 6;
    stepProjects(closed);
    check(
      count(closed) === 1 &&
        closed.resources.wood === 12 &&
        (quoted.site?.x !== original.x || quoted.site?.y !== original.y),
      'RF-07 reopen at a different clear site after the obstruction'
    );

    const continuity = fresh();
    open(continuity);
    const old = project(continuity, 'dorm');
    check(old.pledge?.witnesses.length, 'Founders actually heard the pledge');
    const alone = structuredClone(continuity);
    old.pledge!.witnesses = old.pledge!.witnesses.slice(0, 1);
    const lonely = project(alone, 'dorm');
    lonely.pledge!.witnesses = [];
    for (const [s, p] of [
      [alone, lonely],
      [continuity, old],
    ] as const) {
      clan(s).find((c) => c.id === p.pledge!.sponsor)!.dead = true;
      startHandsFree(s);
      pledgeHeld(s, p);
    }
    check(
      !lonely.pledge!.successor && old.pledge!.witnesses.includes(old.pledge!.successor!),
      'RF-30 only a living witness may claim the old promise'
    );

    const cold = fresh();
    open(cold);
    const order = project(cold, 'dorm');
    const worker = clan(cold).find((c) => c.id === order.ownerId)!;
    const t = order.trees[0];
    const near = safeTrees(cold, 16).find((other) => Math.hypot(t.x - other.x, t.y - other.y) > 4)!;
    worker.x = near.x + 0.5;
    worker.y = near.y + 0.5;
    worker.job = { type: 'chop', label: 'Cutting timber', targetX: t.x, targetY: t.y };
    cold.season = 'winter';
    cold.hour = 14;
    const shift = (s: GameState, freeze: boolean) => {
      s.weather.type = freeze ? 'cold_snap' : 'clear';
      s.gameTime += 2;
      stepProjects(s);
    };
    shift(cold, true);
    check(
      order.suspended?.length && worker.job.type === 'idle' && cold.tiles[t.y][t.x].designation === 'none',
      'RF-27 suspend an actual timber route on a cold snap'
    );
    check(!learnedTimberRoute(cold, order, [t, near]), 'One cold interruption does not condemn the route');
    shift(cold, false);
    check(cold.tiles[t.y][t.x].designation === 'chop', 'Retry the original route when the cold passes');
    worker.job = { type: 'chop', label: 'Cutting timber', targetX: t.x, targetY: t.y };
    shift(cold, true);
    const paired = structuredClone(cold);
    startHandsFree(paired);
    paired.deliberation!.people[worker.id].routes = [];
    const unrelated = structuredClone(cold);
    startHandsFree(unrelated);
    unrelated.deliberation!.people[worker.id].facts = [];
    const spring = structuredClone(cold);
    startHandsFree(spring);
    spring.season = 'spring';
    for (const s of [cold, paired, unrelated, spring]) shift(s, false);
    const target = (s: GameState) => JSON.stringify(project(s, 'dorm').trees[0]);
    check(
      target(cold) === JSON.stringify(near) &&
        cold.tiles[near.y][near.x].designation === 'chop' &&
        cold.tiles[t.y][t.x].designation === 'none',
      'RF-27 choose the nearer real, reachable tree and release the old mark'
    );
    check(
      target(paired) === JSON.stringify(t) && target(unrelated) === target(cold),
      'RF-28 replay without the two cold trips keeps the original, unrelated facts do not matter'
    );
    check(target(spring) === target(paired), 'A new season retires the winter detour');
    endHandsFree(cold);
    check(!deliberationFor(cold, worker), 'Revocation stops autonomous intent immediately');

    // Same education opportunities on both branches. The completed lesson,
    // not the request for it, establishes the debt.
    const classRoom = fresh();
    const [learner, tutor] = clan(classRoom).sort((a, b) => a.id.localeCompare(b.id));
    classRoom.pawns = [learner, tutor];
    classRoom.gameTime = 20;
    classRoom.hour = 12;
    for (const [i, c] of classRoom.pawns.entries()) {
      c.x = 26.5 + i;
      c.y = 20.5;
      c.rest = 93;
      c.food = 93;
      c.job = { type: 'idle', label: 'Idle' };
      c.path = [];
      c.origin = {
        profession: 'chef',
        ambition: 'Cook',
        reason: 'Feed the crew',
        socialSkill: 4,
        limitation: 'none',
        version: 1,
      };
      delete c.passions;
      c.skills = {
        construction: 6,
        growing: 6,
        cooking: 6,
        medical: 6,
        intellectual: 6,
        melee: 6,
        mining: i ? 3 : 10,
        shooting: i ? 10 : 1,
      };
    }
    startHandsFree(classRoom);
    {
      const lesson=structuredClone(classRoom);
      startHandsFree(lesson);
      const [expert,backup]=lesson.pawns;
      check(teachingOptions(lesson).some(o=>o.skill==='mining'&&o.teacher===expert&&o.student===backup),
        'only expert can sponsor a succession lesson');
      check(!requestTeaching(lesson,'cooking') && requestTeaching(lesson,'mining') &&
        !requestTeaching(lesson,'shooting'),'one request only for a genuinely vulnerable skill');
      check(!lesson.workshop?.lesson&&backup.skills.mining===3,'no credit for a request');
      const unsafe=structuredClone(lesson);
      startHandsFree(unsafe);
      unsafe.pawns[1].bleeding=.2;
      stepWorkshop(unsafe);
      check(!unsafe.workshop?.lesson&&!!pendingRequest(unsafe),'aid takes priority');
      const refusal=structuredClone(lesson);
      refusal.relationships={[expert.id]:{[backup.id]:{opinion:-55,status:'rival',sharedEvents:3,lastInteractAt:0}}};
      check(teachingStatus(refusal).includes('On hold'),'rival will not accept a directed request');
      const lapse=structuredClone(lesson);
      lapse.day+=3;
      check(!pendingRequest(lapse)&&teachingStatus(lapse).includes('expired'),'expiry restores normal priorities');
      const remote=structuredClone(lesson);
      startHandsFree(remote);
      remote.pawns[1].x+=7;
      stepWorkshop(remote);
      check(!remote.workshop?.lesson,'no remote teaching');
      stepWorkshop(lesson);
      check(lesson.workshop?.lesson?.student===backup.id&&lesson.workshop.lesson.skill==='mining',
        'the requested backup goes first instead of the original shooting lesson');
      lesson.gameTime+=6.1;
      stepWorkshop(lesson);
      check(!pendingRequest(lesson)&&!!lesson.workshop?.request?.result&&expert.rest===91&&
        lesson.workshop?.results[backup.id]?.skill==='mining','real lesson costs time and teacher rest');
      check(teachingStatus(lesson).includes(backup.name)&&!!lesson.workshop?.favors[backup.id],
        'the request preserves the reciprocal favor and reports the outcome');
    }
    stepWorkshop(classRoom);
    check(
      classRoom.workshop?.lesson?.student === learner.id && !classRoom.workshop?.favors[learner.id],
      'RF-29 request alone has no debt'
    );
    classRoom.gameTime += 7;
    stepWorkshop(classRoom);
    const debt = classRoom.workshop!.favors[learner.id];
    check(
      debt?.teacher === tutor.id &&
        classRoom.living!.events.some((e) => e.id === debt.effect && e.action === 'train'),
      'RF-29 real practice establishes a favor'
    );
    tutor.awayOnExpeditionId = 'qa-expedition';
    classRoom.day += 4;
    classRoom.gameTime += 480;
    stepWorkshop(classRoom);
    check(
      !classRoom.workshop!.lesson && classRoom.workshop!.favors[learner.id] === debt,
      'RF-29 no repayment to an absent tutor'
    );
    delete tutor.awayOnExpeditionId;
    classRoom.gameTime += 2;
    const forgotten = structuredClone(classRoom);
    delete forgotten.workshop!.favors[learner.id];
    startHandsFree(forgotten);
    stepWorkshop(classRoom);
    stepWorkshop(forgotten);
    check(
      classRoom.workshop!.lesson?.student === tutor.id &&
        forgotten.workshop!.lesson?.student === learner.id &&
        classRoom.living!.events.some((e) => e.memory === debt.effect),
      'RF-29 same physical state, remembered favor reverses teacher and pupil'
    );
    tutor.drafted = true;
    classRoom.gameTime += 2;
    stepWorkshop(classRoom);
    check(
      !classRoom.workshop!.lesson && classRoom.workshop!.favors[learner.id] === debt,
      'RF-29 interrupted lesson does not settle a debt'
    );
    tutor.drafted = false;
    classRoom.gameTime += 10;
    stepWorkshop(classRoom);
    classRoom.gameTime += 7;
    stepWorkshop(classRoom);
    check(
      !classRoom.workshop!.favors[learner.id] &&
        classRoom.living!.events.filter((e) => e.action === 'train').length === 2,
      'RF-29 second completed lesson settles the debt exactly once'
    );

    const power = fresh();
    power.research.unlocked.electricity = true;
    power.hour = 12;
    power.resources.steel = 100;
    const idea = {
      id: 'cooler',
      goal: 'cooler' as const,
      sponsor: clan(power)[0].id,
      supportedAt: 0,
      losses: 0,
      stage: 'supported' as const,
      reason: 'Food',
      reviewAt: 0,
    };
    const off = assessAppliance(power, idea);
    check(
      !off.grid.generated && off.problems.some((p) => p.includes('solar panel')),
      'RF-34 no cooler on zero supply'
    );
    power.tiles[10][10].structure = { type: 'solar_panel', hp: 80, maxHp: 80 };
    markGridDirty(power);
    const daylight = assessAppliance(power, idea);
    check(
      daylight.grid.generated > 0 && daylight.problems.some((p) => p.includes('battery')),
      'RF-34 daytime panel does not promise overnight power'
    );
    power.hour = 23;
    const night = assessAppliance(power, idea);
    check(
      !night.grid.generated && night.problems.some((p) => p.includes('charge the batteries')),
      'RF-34 verify the actual night deficit'
    );

    // Same worksite, shift eligibility, public priorities, skill and stamina.
    // Change a local goal only. The best two real offers must differ.
    const aims = new Set<string>(),
      starters = new Set<string>();
    for (const role of ['chef', 'builder', 'scout', 'miner', 'guard', 'scholar']) {
      const goals = structuredClone(fork);
      goals.tiles[17][23].structure!.hp = 140;
      const [lead, peer, by] = clan(goals);
      by.roles.builder = false;
      for (const c of [lead, peer]) {
        c.origin = {
          profession: c === lead ? role : 'guard',
          ambition: 'Work here',
          socialSkill: 4,
          reason: 'Build a home',
          limitation: 'none',
          version: 1,
        };
        c.skills.construction = 6;
        c.food = 90;
        c.rest = 90;
      }
      goals.relationships = {};
      open(goals);
      aims.add(deliberationFor(goals, lead)!.aim);
      starters.add(project(goals).pledge!.assigned);
      check(project(goals).pledge!.choices.length === 2, 'Two available workers submitted valid offers');
    }
    check(
      aims.size === 6 && starters.size === 2,
      'Six local ambitions. Different first shifts at the same site.'
    );

    const quiet = structuredClone(fork);
    quiet.tiles[17][23].structure!.hp = 140;
    for (const c of clan(quiet).slice(1)) c.roles.builder = false;
    open(quiet);
    const beforeDecision = quiet.living!.events.find((e) => e.kind === 'decision')!;
    check(
      !!beforeDecision && !beforeDecision.debate,
      'RF-35 no argument without a competing shift or newer evidence'
    );
    const durable = project(quiet).pledge!;
    quiet.day += 28;
    quiet.gameTime += 28 * 120;
    quiet.season = 'autumn';
    for (let i = 0; i < 320; i++)
      emitLiving(quiet, { actor: cook.id, plan: 'routine', kind: 'fact', text: 'Checked the stockpile.' });
    check(
      quiet.living!.events.length === 100 && !quiet.living!.events.some((e) => e.id === beforeDecision.id),
      'RF-41 old detail evicted from bounded feed'
    );
    const set = localStorage.setItem;
    let tripped = false;
    localStorage.setItem = function (key, value) {
      if (!tripped && value.includes('"encodedTiles"')) {
        tripped = true;
        throw Object.assign(Error('Full'), { name: 'QuotaExceededError', code: 22 });
      }
      set.call(this, key, value);
    };
    try {
      const compressed = saveNewColony(quiet);
      check(compressed.ok && compressed.pruned && tripped, 'RF-41 automatic compact retry actually ran');
    } finally {
      localStorage.setItem = set;
    }
    const compact = loadSaveSlot(quiet.colonyId!)!;
    deleteSaveSlot(quiet.colonyId!);
    const kept = project(compact).pledge!;
    check(
      kept.basis.source === durable.basis.source &&
        kept.basis.why === durable.basis.why &&
        kept.decision === durable.decision &&
        kept.sponsor === durable.sponsor &&
        JSON.stringify(kept.witnesses) === JSON.stringify(durable.witnesses) &&
        count(compact) === 1,
      'RF-41 old promise and provenance survive seasons, 320 routine facts and aggressive pruning'
    );

    const sleep = fresh();
    close(sleep, []);
    const sleeper = clan(sleep)[0];
    sleep.pawns = [sleeper];
    for (const t of sleep.tiles[10].slice(4, 17)) {
      t.structure = null;
      t.natural = 'none';
      t.terrain = 'grass';
      t.fire = 0;
      t.blueprint = null;
    }
    const bed = sleep.tiles[10][15];
    bed.structure = { type: 'bed', hp: 90, maxHp: 90 };
    Object.assign(sleeper, { x: 5.5, y: 10.5, hp: 70, maxHp: 100, food: 90, rest: 10, bleeding: 0 });
    markGridDirty(sleep);
    startHandsFree(sleep);
    check(tryRestAt(sleep, sleeper, bed), 'RF-42 distant bed chosen');
    run(sleep, 0.2);
    check(!isResting(sleeper) && sleeper.path.length && saveNewColony(sleep).ok, 'RF-42 saved in transit');
    const walking = loadSaveSlot(sleep.colonyId!)!;
    deleteSaveSlot(sleep.colonyId!);
    const resumed = clan(walking)[0];
    check(
      !resumed.path.length && !isResting(resumed) && restJobLabel(resumed) === 'Walking to bed',
      'RF-42 empty serialized path does not prove arrival'
    );
    startHandsFree(walking);
    walking.speed = 1;
    stepSimulation(walking, 1 / 30);
    check(
      resumed.path.length && resumed.hp === 70 && resumed.rest <= sleeper.rest,
      'RF-42 route rebuilt without recovery'
    );
    let early = false;
    for (let i = 0; i < 600 && !isResting(resumed); i++) {
      const energy = resumed.rest;
      stepSimulation(walking, 1 / 30);
      if (!isResting(resumed) && (resumed.hp > 70 || resumed.rest > energy)) early = true;
    }
    run(walking, 0.2);
    check(
      !early && isResting(resumed) && resumed.x === 15.5 && resumed.y === 10.5 && resumed.hp > 70,
      'RF-42 only actual arrival permits recovery'
    );
  } finally {
    Math.random = savedRandom;
  }
  return {
    assertions,
    detail:
      'RF-04–10, 27–30, 34–35, 41–42 · budgets, wall debate, local reports, cold routes, favors, power, compact saves and bed travel',
  };
}
