import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { recordRescueBond } from '../src/game/social/social';
import { startHandsFree } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import {
  addAlert,
  applyDamageToPawn,
  commandDraftedMove,
  commandRescuePawn,
  getCriticalTriageStatus,
  stepSimulation,
} from '../src/game/engine';
import {
  activeMedic,
  assessRescue,
  bloodSeconds,
  coordinateAid,
  dispatch,
  isMedical,
  rankCare,
  reserveMedic,
} from '../src/game/ai/rescue';
import type { GameState, Pawn } from '../src/game/types';

const rounded = (value: number) => Number(value.toFixed(3));
type Injury = 'mild' | 'oneDown' | 'bothDown' | 'moreBlood' | 'criticalStanding';
type Outcome = { dead: boolean; at: number; cause?: string };
const injuries: Injury[] = ['mild', 'oneDown', 'bothDown', 'moreBlood', 'criticalStanding'];

// Reproduce the supplied paired fixtures. Only the life-debt marker changes.
// Both branches keep the same rescue event, opinion, positions and clock.
export function triageFixtures() {
  const original = Math.random,
    now = Date.now;
  let rng = 1,
    t = 0;
  const reset = (seed: number) => {
    rng = seed;
    t = 0;
  };
  Math.random = () => (rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 4294967296;
  Date.now = () => 1798361109187 + Math.floor(t * 1000);
  function run(base: GameState, seed: number, fixture: Injury, delay: number, real: boolean, debt: boolean) {
    reset(seed + 40);
    const s = structuredClone(base);
    startHandsFree(s);
    const [medic, b, d] = s.pawns;
    medic.priorities!.doctor = 1;
    medic.roles.doctor = true;
    if (!debt) delete medic.owedLifeTo;
    function wound(p: Pawn, n: number, knockout: boolean) {
      const amount = knockout ? Math.ceil(p.hp / n) : 18;
      for (let i = 0; i < n; i++) applyDamageToPawn(s, p, amount, true);
      if (knockout !== p.downed) throw Error('Unexpected injury state');
    }
    if (fixture === 'mild') {
      wound(b, 2, false);
      wound(d, 1, false);
      b.bleeding = 0.21;
      d.bleeding = 0.1;
    }
    if (fixture === 'oneDown') {
      wound(b, 4, true);
      wound(d, 1, false);
    }
    if (fixture === 'bothDown') {
      if (real) {
        medic.drafted = d.drafted = true;
      }
      wound(b, 4, true);
      if (real) for (let i = 0; i < delay * 30; i++) stepSimulation(s, 1 / 30);
      if (!b.downed) throw Error('Unexpected rescue before the second injury');
      wound(d, 4, true);
      if (real) medic.drafted = d.drafted = false;
      else b.hp -= delay * b.bleeding;
    }
    if (fixture === 'moreBlood') {
      wound(b, 5, true);
      wound(d, 4, true);
    }
    if (fixture === 'criticalStanding') {
      wound(b, 4, false);
      b.hp = 8;
      wound(d, 4, false);
    }
    const onset = s.gameTime;
    const setup = (p: Pawn) => ({
      hp: rounded(p.hp),
      bleeding: p.bleeding,
      lifeSec: rounded(bloodSeconds(p)),
      eta: assessRescue(s, p, true, medic).candidate?.seconds,
    });
    const conditions = [setup(b), setup(d)];
    const patients: Record<string, Outcome> = {};
    let first: string | undefined, priority: string | undefined;
    const jobs: [number, string, string?][] = [];
    let job = '';
    for (let tick = 0; tick < 450 && s.speed && !s.gameOver; tick++) {
      stepSimulation(s, 1 / 30);
      t = s.gameTime - onset;
      const target = s.pawns.find((p) => p.id === medic.job.targetId)?.name;
      if (tick === 0) {
        first = target;
        priority = getCriticalTriageStatus(s)?.patientName;
      }
      const key = medic.job.type + '-' + target;
      if (job !== key) {
        job = key;
        jobs.push([rounded(t), medic.job.type, target]);
      }
      for (const p of [b, d])
        if (!patients[p.name] && (p.dead || p.bleeding === 0))
          patients[p.name] = {
            dead: p.dead,
            at: rounded(t),
            cause: s.memorials?.find((m) => m.id === p.id)?.causeOfDeath,
          };
      if (patients[b.name] && patients[d.name]) break;
    }
    return {
      seed,
      group: real ? 'delays' : 'rescue',
      fixture,
      mode: debt ? 'debt' : 'normal',
      delay,
      conditions,
      first,
      priority,
      jobs,
      bram: patients[b.name],
      dax: patients[d.name],
    };
  }
  const records: ReturnType<typeof run>[] = [];
  try {
    for (let seed = 85401; seed <= 85420; seed++) {
      reset(seed);
      const s = createInitialGameState(
        'Test',
        'temperate',
        'chill',
        'crashlanded',
        generateStartingCrew('crashlanded', true),
        [],
        false,
        false,
        true,
        false
      );
      s.speed = 1;
      recordRescueBond(s, s.pawns[2], s.pawns[0], addAlert);
      for (const injury of injuries)
        for (const delay of injury === 'bothDown' ? [0, 4, 5, 6] : [0])
          for (const debt of [false, true]) records.push(run(s, seed, injury, delay, false, debt));
      for (const delay of [5, 6])
        for (const debt of [false, true]) records.push(run(s, seed, 'bothDown', delay, true, debt));
    }
  } finally {
    Math.random = original;
    Date.now = now;
  }
  return records;
}

export function runTriageSafetyTests(rows = triageFixtures()) {
  let assertions = 0;
  const check = (ok: unknown, msg: string) => {
    if (!ok) throw Error(msg);
    assertions++;
  };
  check(rows.length === 400, 'Incomplete paired trials');
  for (const r of rows) {
    check(
      r.bram && !r.bram.dead && r.dax && !r.dax.dead,
      'Preventable death or unresolved bleeding ' + [r.group, r.seed, r.fixture, r.delay, r.mode].join('/')
    );
    if (r.fixture === 'mild' && r.mode === 'debt')
      check(r.first === 'Dax', 'A safe social preference was lost');
    if (r.fixture === 'bothDown') {
      check(r.priority === r.first, 'Triage and actual dispatch disagree');
      check(r.first === (r.delay === 0 && r.mode === 'debt' ? 'Dax' : 'Bram'), 'Wrong deadline or safe tie');
    }
  }
  edgeCases(check);
  return {
    assertions,
    detail: '320 paired injury cases, 80 staggered wounds, path, treatment, claims and player orders',
  };
}

type Check = (ok: unknown, message: string) => void;

function edgeCases(check: Check) {
  const base = createInitialGameState(
    'Triage',
    'temperate',
    'chill',
    'crashlanded',
    generateStartingCrew('crashlanded', true),
    [],
    false,
    false,
    true,
    false
  );
  base.pawns = base.pawns.slice(0, 3);
  base.nextEventAt = 9999;
  base.speed = 1;
  base.simulation = { rng: 30741, sequence: 0, remainder: 0 };
  base.resources.medicine = 1;
  for (const row of base.tiles)
    for (const t of row) {
      Object.assign(t, { terrain: 'grass', natural: 'none', fire: 0, structure: null, blueprint: null });
    }
  markGridDirty(base);
  for (const [i, p] of base.pawns.entries()) {
    Object.assign(p, {
      x: 15.5 + i,
      y: 15.5,
      maxHp: 100,
      hp: 100,
      dead: false,
      downed: false,
      drafted: false,
      mentalBreakUntil: 0,
      carrying: null,
      bleeding: 0,
      hasBionic: false,
      trait: 'Brave',
      path: [],
      job: { type: 'idle', label: 'Waiting' },
    });
    p.roles.doctor = i === 0;
    p.priorities!.doctor = i === 0 ? 1 : 0;
    p.skills.medical = 5;
  }
  const setup = () => {
    const s = structuredClone(base);
    const [medic, bram, dax] = s.pawns;
    return { s, medic, bram, dax };
  };
  const down = (p: Pawn, seconds = 14) => Object.assign(p, { downed: true, hp: seconds, bleeding: 1 });
  const step = (s: GameState, seconds = 1 / 30) => {
    for (let i = 0; i < seconds * 30; i++) stepSimulation(s, 1 / 30);
  };
  // The shorter deadline alone is wrong here: one casualty is along the route to the other.
  {
    const { s, medic, bram, dax } = setup();
    down(bram, 10.5).x = 25.5;
    down(dax, 11).x = 16.5;
    medic.owedLifeTo = bram.id;
    const first = rankCare(s, [bram, dax])[0];
    check(
      first.patient === dax && first.losses === 0 && rankCare(s, [dax, bram])[1].losses === 1,
      'A shorter deadline displaced the only viable sequence'
    );
    check(getCriticalTriageStatus(s)?.patientId === dax.id, 'Banner disagrees with route lookahead');
    const reverse = structuredClone(s);
    check(commandRescuePawn(reverse, bram.id), 'Manual comparison order not accepted');
    step(reverse, 12);
    check(reverse.pawns[2].dead, 'Reverse order did not demonstrate the missed deadline');
    step(s);
    check(
      activeMedic(s, dax) === medic && medic.job.triageReason?.includes('More lives'),
      'Job disagrees with banner or has no reason'
    );
    step(s, 12);
    check(!bram.dead && !dax.dead && !bram.bleeding && !dax.bleeding, 'Route-aware plan did not save both');
    check(
      s.resources.medicine === 0 && medic.lifeStats?.patientsTended === 2,
      'One unit spent twice or treatment missing'
    );
  }
  {
    const { s, medic, bram, dax } = setup();
    down(bram, 1);
    down(dax, 9);
    check(
      !assessRescue(s, bram, true).candidate && getCriticalTriageStatus(s)?.patientId === dax.id,
      'Impossible rescue blocked the other patient'
    );
    coordinateAid(s);
    check(activeMedic(s, dax) === medic, 'No aid to reachable patient');
    step(s, 7);
    check(bram.dead && !dax.dead && !dax.bleeding, 'Impossible deadline was hidden or survivor lost');
  }
  {
    const { s, medic, bram, dax } = setup();
    down(bram, 12).x = 20.5;
    down(dax, 14).x = 14.5;
    s.tiles[15][20].fire = 1;
    coordinateAid(s);
    check(activeMedic(s, dax) === medic && !activeMedic(s, bram), 'Rescue through fire or unsafe target');
    s.tiles[15][20].fire = 0;
    dax.x = 16.5;
    dax.y = 19.5;
    step(s);
    check(
      medic.job.targetY === 19 && medic.path.length > 0 && dax.hp < 14 && s.resources.medicine === 1,
      'Moving patient received remote treatment or route did not change'
    );
  }
  {
    const { s, medic, bram } = setup();
    down(bram, 18).x = 21.5;
    for (const row of s.tiles) row[18].structure = { type: 'wood_wall', hp: 90, maxHp: 90 };
    const gate = s.tiles[15][18];
    gate.structure = { type: 'door', hp: 80, maxHp: 80 };
    markGridDirty(s);
    coordinateAid(s);
    check(activeMedic(s, bram) === medic && medic.path.length, 'Open doorway not usable');
    // Colony doors normally open for residents. Seal that doorway with a wall.
    gate.structure = { type: 'wood_wall', hp: 90, maxHp: 90 };
    markGridDirty(s);
    step(s);
    check(!activeMedic(s, bram) && medic.x < 18 && s.resources.medicine === 1, 'Sealed gate crossed');
    gate.structure = null;
    markGridDirty(s);
    step(s);
    check(activeMedic(s, bram) === medic, 'No recovery after gate reopened');
    const leg = medic.path[1];
    s.tiles[Math.floor(leg.y)][Math.floor(leg.x)].fire = 1;
    step(s);
    check(
      !medic.path.some((pt) => s.tiles[Math.floor(pt.y)][Math.floor(pt.x)].fire),
      'Old route through a new fire'
    );
  }
  {
    const { s, medic, bram, dax } = setup();
    down(bram);
    dax.roles.doctor = true;
    dax.priorities!.doctor = 2;
    coordinateAid(s);
    check(activeMedic(s, bram) === medic && !dispatch(s, bram, true, dax), 'Duplicate assignment');
    down(medic, 20);
    coordinateAid(s);
    check(activeMedic(s, bram) === dax && !isMedical(medic), 'Fallen responder retained a claim');
  }
  {
    const { s, medic, bram, dax } = setup();
    down(bram);
    dax.roles.doctor = true;
    dax.priorities!.doctor = 2;
    coordinateAid(s);
    // A stale duplicated claim from a save must not be paid or charged twice.
    dax.job = { ...medic.job, progress: 3.57 };
    medic.job.progress = 3.48;
    step(s, 1);
    check(
      !activeMedic(s, bram) &&
        !isMedical(dax) &&
        !isMedical(medic) &&
        s.resources.medicine === 0 &&
        dax.lifeStats?.patientsTended === 1 &&
        !medic.lifeStats?.patientsTended &&
        bram.hp <= 36,
      'Duplicate settlement or stale claim survived'
    );
  }
  {
    const { s, medic, bram, dax } = setup();
    down(bram);
    medic.drafted = true;
    commandDraftedMove(s, [medic.id], 26, 19);
    dax.drafted = true;
    commandDraftedMove(s, [dax.id], 26, 18);
    coordinateAid(s);
    check(
      !reserveMedic(s) && !commandRescuePawn(s, bram.id) && medic.job.type === 'move' && medic.drafted,
      'Movement orders were hijacked'
    );
    medic.drafted = false;
    medic.job = { type: 'idle', label: 'Ready' };
    medic.path = [];
    medic.priorities!.doctor = 0;
    coordinateAid(s);
    check(!activeMedic(s, bram), 'Disabled doctor silently selected');
    check(
      commandRescuePawn(s, bram.id) && activeMedic(s, bram) === medic,
      'Manual order could not override priorities'
    );
    down(dax, 5);
    coordinateAid(s);
    check(activeMedic(s, bram) === medic && medic.job.manualAid, 'Autonomy overrode manual choice');
  }
  {
    const { s, medic, bram, dax } = setup();
    down(bram, 16);
    coordinateAid(s);
    down(dax, 5);
    coordinateAid(s);
    check(
      activeMedic(s, dax) === medic && !activeMedic(s, bram),
      'A new urgent deadline did not replace an early claim'
    );
    step(s, 10);
    check(!bram.dead && !dax.dead && !bram.bleeding && !dax.bleeding, 'Claim change failed to save both');
  }
  {
    const { s, medic, bram, dax } = setup();
    down(bram, 18);
    coordinateAid(s);
    medic.job.progress = 3.54;
    down(dax, 6);
    for (let i = 0; i < 20; i++) coordinateAid(s);
    check(activeMedic(s, bram) === medic && medic.job.progress === 3.54, 'Near-complete care reset');
    step(s, 5);
    check(
      !bram.bleeding && !dax.bleeding && medic.lifeStats?.patientsTended === 2,
      'Nearly finished care did not settle once'
    );
  }
  {
    const { s, medic, bram, dax } = setup();
    startHandsFree(s);
    down(bram, 12);
    down(dax, 12);
    medic.owedLifeTo = dax.id;
    check(
      rankCare(s, [bram, dax])[0].patient === dax && rankCare(s, [dax, bram])[0].patient === dax,
      'Tied urgency lost debt or depended on roster order'
    );
    coordinateAid(s);
    check(
      medic.job.triageReason?.includes('bandage') && activeMedic(s, dax) === medic,
      'Last medicine not reserved'
    );
    step(s, 10);
    check(
      s.resources.medicine === 1 && !bram.bleeding && !dax.bleeding && bram.hp < 24 && dax.hp < 24,
      'Automatic bandaging spent emergency reserve or granted a full heal'
    );
  }
}
