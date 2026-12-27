import type { GameState, Pawn, Tile } from '../types';
import type { Point, Project } from './planTypes';
import { projectLabel } from './planTypes';
import { emitLiving, handsFreeActive } from './living';
import { availableForAssignment } from '../character/journey';
import { isResting } from '../character/rest';
import { professionOf } from '../crew';
import { getColonyIndex } from '../colonyIndex';
import { getAmbientTemperature, hasLineOfSight } from '../engine';
import { STRUCTURES } from '../constants';
import { wallReserved } from '../story/campLife';

const aims = {
  feed: 'Keep everyone fed',
  shelter: 'Keep our home safe',
  explore: 'Find good supply routes',
  autonomy: 'Learn to manage on my own',
  fairness: 'Share the workload',
  teach: 'Pass on a skill',
};
type Motive = keyof typeof aims;
type Belief = Point & {
  key: string;
  source: 'seen' | 'report' | 'ledger';
  from: string;
  confidence: number;
  observed: number;
  expires: number;
  subject: string;
  value: number;
};
type Intent = { next: string; why: string; alternative: string; trust?: string };
type Resident = {
  motive: Motive;
  facts: Belief[];
  shifts: number;
  assignments: number;
  intent?: Intent & { until: number };
  reliability: Record<string, number>;
  routes: Array<Point & { misses: number; season: GameState['season']; last: number }>;
};
export interface Deliberation {
  version: 1;
  people: Record<string, Resident>;
}
export interface Pledge {
  sponsor: string;
  witnesses: string[];
  assigned: string;
  made: number;
  decision: string;
  task: 'chop' | 'build' | 'repair' | 'sow';
  repair?: Point & { hp: number; max: number; worker?: string };
  successor?: string;
  claimed?: string;
  delivered?: boolean;
  credit?: boolean;
  choices: { person: string; score: number }[];
  // Keep decision provenance even after routine events roll out of the Watch feed.
  basis: { source: string; fact: string; why: string; choice: string; alternative: string; at: Point };
}
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
const center = (pt: Point) => ({ x: pt.x + 0.5, y: pt.y + 0.5 });
const person = (s: GameState, id: string) => s.pawns.find((c) => c.id === id);
const ready = (s: GameState, c: Pawn) =>
  availableForAssignment(s, c) &&
  !c.drafted &&
  !isResting(c) &&
  c.hp >= 35 &&
  c.bleeding <= 0.35 &&
  c.mentalBreakUntil <= s.gameTime &&
  !c.job.lesson &&
  !['rescue', 'tend', 'attack', 'social_fight', 'firefight', 'flee', 'warm_up'].includes(c.job.type);
const sees = (s: GameState, a: Pawn, b: Point, range = 4) =>
  distance(a, b) <= range && hasLineOfSight(s, a.x, a.y, b.x, b.y);
function motiveOf(c: Pawn): Motive {
  switch (professionOf(c).id) {
    case 'chef':
    case 'grower':
      return 'feed';
    case 'builder':
    case 'medic':
      return 'shelter';
    case 'scout':
      return 'explore';
    case 'scholar':
      return 'teach';
    case 'miner':
      return 'autonomy';
    default:
      return 'fairness';
  }
}
function resident(s: GameState, c: Pawn): Resident {
  if (s.deliberation?.version !== 1 || !s.deliberation.people) s.deliberation = { version: 1, people: {} };
  return (s.deliberation.people[c.id] ??= {
    motive: motiveOf(c),
    facts: [],
    shifts: 0,
    assignments: 0,
    reliability: {},
    routes: [],
  });
}
export function deliberationFor(s: GameState, c: Pawn): (Intent & { aim: string }) | undefined {
  if (!handsFreeActive(s)) return;
  const m = s.deliberation?.people?.[c.id];
  if (!m) return;
  const active = m.intent && m.intent.until > s.gameTime;
  return {
    aim: aims[m.motive],
    ...(active
      ? m.intent!
      : { next: c.job.label, why: 'Following my work schedule.', alternative: 'Wait for a new request.' }),
  };
}
function learn(m: Resident, f: Belief) {
  m.facts = [f, ...m.facts.filter((b) => b.key !== f.key)].slice(0, 12);
}
function report(s: GameState, from: Pawn, to: Pawn, f: Belief) {
  const m = resident(s, to);
  learn(m, {
    ...f,
    source: 'report',
    from: from.id,
    confidence: Math.min(0.95, 0.65 + (m.reliability[from.id] ?? 0) * 0.08),
  });
}

// A diagnosis or defect can only be reported by a witness. No transitive
// broadcasting through a line of people standing four tiles apart.
export function observeCamp(s: GameState) {
  if (!handsFreeActive(s)) return;
  const villagers = s.pawns.filter((c) => ready(s, c));
  const hurt = s.pawns.filter(
    (c) =>
      c.faction === 'colony' &&
      !c.dead &&
      !c.awayOnExpeditionId &&
      (c.downed || c.bleeding > 0.05 || c.hp < c.maxHp * 0.8)
  );
  const walls = getColonyIndex(s).damagedStructures.filter(
    (t) =>
      t.structure &&
      t.structure.hp < t.structure.maxHp * 0.85 &&
      ['door', 'wood_wall', 'stone_wall'].includes(t.structure.type) &&
      t.designation !== 'deconstruct' &&
      !wallReserved(s, t)
  );
  for (const a of villagers) {
    const m = resident(s, a);
    m.facts = m.facts.filter((b) => {
      if (b.expires <= s.gameTime) return false;
      // Supersede an old report only after personally checking the site.
      if (b.subject === 'wall' && sees(s, a, center(b), 3)) return false;
      if (b.key.startsWith('injury-')) {
        const target = person(s, b.subject);
        if (target && !target.dead && !target.awayOnExpeditionId && sees(s, a, target, 3)) return false;
      }
      return true;
    });
    for (const t of walls) {
      if (!sees(s, a, center(t), 3)) continue;
      learn(m, {
        key: 'wall-' + t.x + '-' + t.y,
        source: 'seen',
        subject: 'wall',
        from: a.id,
        x: t.x,
        y: t.y,
        value: t.structure!.hp,
        observed: s.gameTime,
        expires: s.gameTime + 16,
        confidence: 1,
      });
    }
    for (const c of hurt) {
      if (!sees(s, a, c, 3)) continue;
      learn(m, {
        key: 'injury-' + c.id,
        source: 'seen',
        subject: c.id,
        from: a.id,
        x: c.x,
        y: c.y,
        value: c.hp,
        observed: s.gameTime,
        expires: s.gameTime + 8,
        confidence: 1,
      });
    }
  }
  if (!hurt.length) return;
  for (const a of villagers) {
    for (const f of resident(s, a).facts.filter((f) => f.source === 'seen' && f.key.startsWith('injury-'))) {
      for (const b of villagers) {
        if (a === b || !sees(s, a, b) || resident(s, b).facts.some((b) => b.key === f.key)) continue;
        report(s, a, b, f);
      }
    }
  }
}

function wallConcern(s: GameState, a: Pawn) {
  return resident(s, a).facts.find((f) => {
    if (f.subject !== 'wall' || f.source !== 'seen' || f.expires <= s.gameTime) return false;
    const t = s.tiles[f.y]?.[f.x],
      w = t?.structure;
    return (
      w &&
      ['wood_wall', 'stone_wall', 'door'].includes(w.type) &&
      w.hp < w.maxHp * 0.85 &&
      !wallReserved(s, t) &&
      t.designation !== 'deconstruct'
    );
  });
}

// Choose a first shift. Public skill and work priorities come from the roster.
// Personal offers require a conversation. Work already in progress is never
// cancelled by this process and an unclaimed turn lapses quickly.
export function considerProject(s: GameState, p: Project, roster: Pawn[], builders: Pawn[]): boolean {
  if (!handsFreeActive(s)) return true;
  const crew = roster.filter((c) => ready(s, c) && c.rest > 20 && c.food > 20);
  const lead = person(s, p.proposerId);
  const a = lead && ready(s, lead) ? lead : crew[0];
  if (!a || !crew.length) {
    p.status = 'blocked';
    p.blocked = 'Waiting for a rested worker.';
    p.retryAt = s.gameTime + 4;
    return false;
  }
  const people = s.pawns
    .filter((c) => c !== a && ready(s, c) && sees(s, a, c))
    .sort((a, b) => a.id.localeCompare(b.id));
  const task = p.trees.length ? 'chop' : p.goal === 'farm' ? 'sow' : 'build';
  const at = p.trees[0] ?? p.site;
  if (!at) return false;
  const am = resident(s, a);
  const label = projectLabel(p).toLowerCase();
  const free = Math.floor(s.resources.wood) - (s.autonomy?.policy.reserve ?? 0);
  learn(am, {
    key: 'wood',
    source: 'ledger',
    subject: 'wood',
    x: a.x,
    y: a.y,
    value: free,
    from: a.id,
    confidence: 1,
    observed: s.gameTime,
    expires: s.gameTime + 5,
  });
  const wantsTimber = task === 'chop';
  const skill = (c: Pawn) => (task === 'build' ? c.skills.construction : c.skills.growing);
  const baseline = crew.includes(a) ? a : crew[0];
  const fit = (c: Pawn) => {
    const m = resident(s, c);
    switch (m.motive) {
      case 'feed':
        return p.goal === 'farm' || p.goal === 'table' || p.goal === 'campfire' ? 1 : 0.15;
      case 'shelter':
        return p.goal === 'dorm' || p.goal === 'heater' || p.goal === 'sandbag' ? 1 : 0.2;
      case 'explore':
        return wantsTimber ? 1 : 0;
      case 'autonomy':
        return a === c ? 1 : 0.25;
      case 'fairness':
        return Math.min(1, 0.4 + 0.25 * (am.shifts - m.shifts));
      case 'teach':
        return p.goal === 'desk' || crew.some((b) => skill(c) > skill(b) + 3) ? 1 : 0;
    }
  };
  const score = (c: Pawn) => {
    const travel = Math.min(1, distance(center(at), c) / 15);
    const history = am.reliability[c.id] ?? 0;
    const rested = Math.min(c.food, c.rest) / 100;
    const trust = (s.relationships?.[a.id]?.[c.id]?.opinion ?? 0) / 100;
    const load = Math.max(-0.08, Math.min(0.08, (am.shifts - resident(s, c).shifts) * 0.025));
    const sameJob = c.job.type === task;
    const mentoring =
      am.motive === 'teach' && a !== c && skill(a) >= skill(c) + 2 && c.rest > 50 && p.goal !== 'dorm';
    return Math.min(
      1,
      Math.max(
        0,
        0.36 +
          0.25 * Math.min(1, skill(c) / 10) +
          0.1 * rested +
          0.15 * fit(c) +
          0.04 * history +
          0.06 * trust +
          load -
          0.13 * travel +
          (mentoring ? 0.12 : 0) +
          (sameJob ? 0.05 : c.job.type === 'idle' ? 0 : -0.08)
      )
    );
  };
  const offers = crew
    .filter((c) => c === baseline || people.includes(c))
    .map((c) => ({ person: c.id, score: score(c) }))
    .sort((x, y) => y.score - x.score || x.person.localeCompare(y.person));
  const top = person(s, offers[0].person)!;
  const won = top !== baseline && offers[0].score > score(baseline) + 0.02;
  let worker = won ? top : baseline;
  let peer = won && top !== a ? top : undefined;
  let repair: Pledge['repair'];
  // A mend costs labour, not wood. Keep a replacement wall's margin in a
  // thin stockpile until someone checks it. A spare builder can work in
  // parallel when both the table and a replacement fit in the budget.
  if (p.goal === 'table') {
    const spare = builders.filter((c) => ready(s, c)).length > 1;
    const margin = STRUCTURES.wood_wall.cost.wood ?? 0;
    if (free < p.cost.wood + margin || !spare || getAmbientTemperature(s) <= 5) {
      const reporter = [a, ...people].find((b) => wallConcern(s, b));
      const f = reporter && wallConcern(s, reporter);
      const fixer = builders.find((c) => ready(s, c));
      if (f && reporter && fixer) {
        const w = s.tiles[f.y][f.x].structure!;
        repair = { x: f.x, y: f.y, hp: w.hp, max: w.maxHp };
        worker = fixer;
        peer = reporter === a ? undefined : reporter;
        if (peer) report(s, peer, a, f);
      }
    }
  }
  const job = repair ? 'repair' : task;
  const target = repair ?? at;
  const work =
    p.goal === 'wood'
      ? 'top up our woodpile'
      : wantsTimber
        ? 'cut wood for the ' + label
        : task === 'sow'
          ? 'plant some rice'
          : p.goal === 'sandbag'
            ? 'lay the sandbags'
            : 'start the ' + label;
  const initial = 'I’ll ' + work;
  const before = repair || baseline === a ? initial : 'Ask ' + baseline.name + ' to ' + work;
  const why = repair
    ? 'The wall is at ' + Math.ceil((100 * repair.hp) / repair.max) + '% strength.'
    : wantsTimber
      ? 'We need ' + Math.ceil(p.target - s.resources.wood) + ' more wood.'
      : p.goal === 'dorm'
        ? 'We need more sheltered beds.'
        : p.goal === 'table'
          ? 'We have no shared table.'
          : p.goal === 'desk'
            ? 'There is no desk for research.'
            : p.goal==='sandbag' && s.postRaidProposal?.edge
              ? 'Cover the ' + ({N:'north',S:'south',W:'west',E:'east'}[s.postRaidProposal.edge]) + ' side after the attack.'
              : p.reason;
  const choice = repair
    ? 'Fix the wall before the table'
    : worker === a
      ? initial
      : 'Ask ' + worker.name + ' to ' + work;
  const exchange = repair
    ? 'I saw a damaged wall. Check it first.'
    : skill(worker) > skill(baseline)
      ? 'I’m better at ' +
        (task === 'build' ? 'building.' : wantsTimber ? 'cutting wood.' : 'planting.') +
        ' Let me start.'
      : distance(center(at), worker) < distance(center(at), baseline)
        ? 'I’m closer. I can start.'
        : am.shifts > resident(s, worker).shifts
          ? 'You’ve done more shifts. Let me help.'
          : 'I can take this shift.';
  const revision = repair ? 'Wall first. I still owe you a table.' : worker.name + ', can you ' + work + '?';
  const witnesses = people.map((c) => c.id);
  const heard = people.filter((c) => !peer || sees(s, peer, c)).map((c) => c.id);
  const fact = emitLiving(s, {
    kind: 'fact',
    actor: peer?.id ?? a.id,
    other: peer ? a.id : undefined,
    plan: p.id,
    text: peer ? exchange : why,
    knownBy: [a.id, ...heard],
    x: target.x,
    y: target.y,
  });
  const alternative = peer ? before : repair ? initial : 'Wait for another shift.';
  const next = repair
    ? 'Resume the table after repairs.'
    : wantsTimber
      ? p.goal === 'wood'
        ? 'Check the stockpile.'
        : 'Lay out the ' + label + '.'
      : 'Check the finished ' + label + '.';
  const decision = emitLiving(s, {
    kind: 'decision',
    actor: a.id,
    other: peer?.id ?? (worker !== a ? worker.id : undefined),
    plan: p.id,
    text: peer
      ? revision
      : worker === a || repair
        ? choice + '.'
        : 'I’ll ask ' + worker.name + ' to ' + work + '.',
    choice,
    why,
    alternative,
    next,
    knownBy: [a.id, ...witnesses],
    causes: [fact],
    x: target.x,
    y: target.y,
    debate: peer
      ? { speakers: [a.id, peer.id], reporter: peer.id, before, evidence: fact, exchange, revision }
      : undefined,
  });
  am.intent = {
    next: choice,
    why,
    alternative,
    until: s.gameTime + 25,
    trust: peer ? 'I heard ' + peer.name + ' in person.' : undefined,
  };
  if (worker !== a && people.includes(worker))
    resident(s, worker).intent = {
      next: repair ? choice : initial,
      why,
      alternative,
      until: s.gameTime + 15,
    };
  p.pledge = {
    sponsor: a.id,
    witnesses,
    assigned: worker.id,
    made: s.gameTime,
    task: job,
    decision,
    repair,
    choices: offers.slice(0, 2),
    basis: {
      source: peer?.id ?? a.id,
      fact: peer ? exchange : why,
      why,
      choice,
      alternative,
      at: { x: target.x, y: target.y },
    },
  };
  p.ownerId = worker.id;
  p.crew = [...new Set([worker.id, ...(p.crew ?? [])])];
  if (repair) {
    p.status = 'blocked';
    p.blocked = 'Repair the wall at ' + repair.x + ', ' + repair.y + ' first. The table can wait.';
    p.version++;
  }
  return !repair;
}

export function effect(
  s: GameState,
  p: Project,
  actor: Pawn,
  action: string,
  text: string,
  before: string,
  after: string,
  at: Point
) {
  const d = p.pledge;
  if (!d || !handsFreeActive(s) || s.gameTime <= d.made) return;
  const recipients = [actor.id, ...s.pawns.filter((c) => ready(s, c) && sees(s, c, actor)).map((c) => c.id)];
  emitLiving(s, {
    kind: 'effect',
    plan: p.id,
    actor: actor.id,
    decision: d.decision,
    causes: [d.decision],
    text,
    action,
    before,
    after,
    target: p.goal + ' ' + at.x + ', ' + at.y,
    knownBy: recipients,
    x: at.x,
    y: at.y,
  });
  if (action !== 'assign') {
    const m = resident(s, actor);
    if (m.intent && m.intent.next === d.basis?.choice) m.intent.until = s.gameTime;
  }
  if (!d.credit && ['deliver', 'repair', 'build', 'prepare'].includes(action)) {
    d.credit = true;
    resident(s, actor).shifts++;
    const lead = person(s, d.successor ?? d.sponsor);
    if (actor.id === d.assigned && lead && actor !== lead && recipients.includes(lead.id)) {
      const m = resident(s, lead);
      m.reliability[actor.id] = Math.min(3, (m.reliability[actor.id] ?? 0) + 1);
    }
  }
}

// The legal work order survives a loss. Only a present witness can claim
// the original promise. Other workers may still do ordinary paid work.
export function pledgeHeld(s: GameState, p: Project) {
  const d = p.pledge;
  if (!d || !handsFreeActive(s)) return false;
  const lead = person(s, d.sponsor);
  if (lead?.dead && !d.successor && p.status !== 'operational' && p.status !== 'used') {
    const heir = s.pawns
      .filter((c) => d.witnesses.includes(c.id) && ready(s, c))
      .sort((a, b) => a.id.localeCompare(b.id))[0];
    if (heir) {
      d.successor = heir.id;
      const text =
        'I heard ' + lead.name + ' promise the ' + projectLabel(p).toLowerCase() + '. I’ll see it through.';
      const fact = emitLiving(s, {
        kind: 'fact',
        actor: heir.id,
        other: lead.id,
        plan: p.id,
        text,
        knownBy: [heir.id],
      });
      emitLiving(s, {
        kind: 'decision',
        actor: heir.id,
        plan: p.id,
        text: 'I’ll take over the ' + projectLabel(p).toLowerCase() + '.',
        choice: 'Carry on the work',
        alternative: 'Leave the work open',
        why: text,
        next: 'Check the site.',
        causes: [fact],
      });
      resident(s, heir).intent = {
        next: 'See the work through.',
        why: text,
        alternative: 'Leave the work open.',
        until: s.gameTime + 40,
      };
      p.ownerId = heir.id;
    }
  }
  if (!d.claimed && s.gameTime > d.made && s.gameTime - d.made < 10) {
    const worker = s.pawns.find((c) => {
      const job = c.job;
      if (job.type !== d.task || job.targetX == null || job.targetY == null || !ready(s, c)) return false;
      const t = s.tiles[job.targetY]?.[job.targetX];
      return (
        t &&
        (d.task === 'repair'
          ? d.repair && same(t, d.repair)
          : d.task === 'chop'
            ? p.trees.some((pt) => same(pt, t))
            : d.task === 'sow'
              ? p.site && t.x >= p.site.x && t.x <= p.site.x + 1 && t.y >= p.site.y && t.y <= p.site.y + 1
              : t.blueprint?.projectId === p.id)
      );
    });
    if (worker) {
      d.claimed = worker.id;
      resident(s, worker).assignments++;
      if (d.assigned !== worker.id) {
        const site = { x: worker.job.targetX!, y: worker.job.targetY! };
        const text =
          worker.name +
          ' picked up the ' +
          (d.task === 'chop'
            ? 'timber run.'
            : d.task === 'repair'
              ? 'repair.'
              : d.task === 'sow'
                ? 'planting.'
                : 'building work.');
        effect(s, p, worker, 'assign', text, 'Requested ' + d.assigned, 'Claimed by ' + worker.id, site);
        resident(s, worker).intent = {
          next: worker.job.label,
          why: 'I took the open shift.',
          alternative: 'Leave the shift open.',
          until: s.gameTime + 15,
        };
      }
    }
  }
  const r = d.repair;
  if (!r) return false;
  const target = s.tiles[r.y]?.[r.x];
  const w = target?.structure;
  if (w && w.hp < w.maxHp && target.designation !== 'deconstruct' && s.gameTime - d.made < 25) {
    const actor = s.pawns.find(
      (c) => c.job.type === 'repair' && c.job.targetX === r.x && c.job.targetY === r.y
    );
    if (actor) r.worker = actor.id;
    return true;
  }
  if (w && w.hp < w.maxHp && s.gameTime - d.made >= 25) {
    d.repair = undefined;
    p.blocked = 'No repair crew reached the wall. Check the route and Build priority.';
    p.retryAt = s.gameTime + 30;
    return true;
  }
  const worker = r.worker && person(s, r.worker);
  if (w && w.hp >= w.maxHp && worker && w.history?.notes?.some((line) => line.startsWith('Repaired on Day ')))
    effect(s, p, worker, 'repair', 'The wall is sound. Back to the table.', r.hp + ' HP', w.hp + ' HP', r);
  d.repair = undefined;
  p.retryAt = 0;
  return false;
}

export function shiftBonus(s: GameState, c: Pawn, t: Tile, task: Pledge['task']) {
  if (
    !handsFreeActive(s) ||
    c.food <= 27 ||
    c.rest <= 26 ||
    c.bleeding > 0 ||
    c.hp < c.maxHp * 0.75 ||
    t.fire
  )
    return 0;
  const claim = s.autonomy?.projects.find((p) => {
    const d = p.pledge;
    if (!d || d.task !== task || p.status === 'paused' || p.status === 'cancelled') return false;
    if (task === 'repair') return d.repair && same(t, d.repair);
    if (s.gameTime - d.made > 6) return false;
    if (task === 'sow')
      return (
        p.goal === 'farm' &&
        p.site &&
        t.x >= p.site.x &&
        t.x <= p.site.x + 1 &&
        t.y >= p.site.y &&
        t.y <= p.site.y + 1
      );
    return task === 'chop'
      ? p.status === 'gathering' && p.trees[0] && same(t, p.trees[0])
      : t.blueprint?.projectId === p.id;
  });
  if (!claim || claim.pledge?.claimed) return 0;
  if (claim.pledge!.assigned === c.id) return task === 'repair' ? 34 : 18;
  return task === 'repair' ? 10 : -8;
}

// A failed trip must have been under way. Cold weather without an actual
// cutter, a suspended route, and a manual designation give no experience.
export function rememberColdTrip(s: GameState, p: Project) {
  if (
    !handsFreeActive(s) ||
    p.decision !== 'delegate' ||
    p.status !== 'gathering' ||
    p.suspended ||
    getAmbientTemperature(s) > 3
  )
    return;
  for (const c of s.pawns) {
    if (!ready(s, c) || c.job.type !== 'chop') continue;
    const t = p.marked.find((t) => t.x === c.job.targetX && t.y === c.job.targetY);
    if (!t || s.tiles[t.y]?.[t.x]?.natural !== 'tree') continue;
    const m = resident(s, c);
    const old = m.routes.find((r) => same(r, t) && r.season === s.season && s.gameTime - r.last < 120);
    const misses = Math.min(3, (old?.misses ?? 0) + 1);
    m.routes = [
      { x: t.x, y: t.y, misses, season: s.season, last: s.gameTime },
      ...m.routes.filter((r) => !same(r, t)),
    ].slice(0, 6);
    m.intent = {
      next: 'Wait for a warmer route.',
      why: 'The cold cut my timber run short.',
      alternative: 'Try a different tree.',
      until: s.gameTime + 15,
    };
    emitLiving(s, {
      kind: 'fact',
      plan: p.id,
      actor: c.id,
      text: 'Too cold to finish my timber run.',
      x: t.x,
      y: t.y,
    });
    p.lastCutter = c.id;
  }
}

// Both routes are physically allowed and cost one tree. Knowledge changes
// the tie-break only if this cutter is still assigned and the season matches.
export function learnedTimberRoute(s: GameState, p: Project, options: Point[]): Point | undefined {
  if (
    !handsFreeActive(s) ||
    !p.pledge ||
    !p.lastCutter ||
    p.decision !== 'delegate' ||
    !p.trees[0] ||
    !p.suspended
  )
    return;
  const c = person(s, p.lastCutter);
  if (!c || !ready(s, c)) return;
  const m = resident(s, c);
  const avoid = (pt: Point) =>
    m.routes.some((r) => same(r, pt) && r.misses >= 2 && r.season === s.season && s.gameTime - r.last < 120);
  const previous = p.trees[0];
  if (!avoid(previous) || !p.suspended.some((t) => same(t, previous))) return;
  const heat = getColonyIndex(s).heatTiles;
  const warmth = (pt: Point) => heat.reduce((n, h) => Math.max(n, h.radius - distance(pt, h)), 0);
  const better = options
    .filter(
      (t) =>
        !avoid(t) &&
        !p.trees.some((o) => same(o, t)) &&
        s.tiles[t.y][t.x].designation === 'none' &&
        (distance(center(t), c) < distance(center(previous), c) || warmth(t) > warmth(previous))
    )
    .sort((a, b) => distance(center(a), c) - distance(center(b), c))[0];
  return better;
}

export function announceNewRoute(s: GameState, p: Project, before: Point, after: Point) {
  const c = person(s, p.lastCutter!);
  if (!c || !p.pledge) return;
  const why = 'The cold stopped me twice on that route.';
  const next = 'Try the tree at ' + after.x + ', ' + after.y + '.';
  const alternative = 'Return to ' + before.x + ', ' + before.y + '.';
  resident(s, c).intent = { next, why, alternative, until: s.gameTime + 25 };
  const fact = emitLiving(s, { kind: 'fact', plan: p.id, actor: c.id, text: why, x: before.x, y: before.y });
  const decision = emitLiving(s, {
    kind: 'decision',
    plan: p.id,
    actor: c.id,
    text: next,
    choice: next,
    why,
    alternative,
    next: 'Bring the timber home.',
    causes: [fact],
    x: after.x,
    y: after.y,
  });
  Object.assign(p.pledge, {
    decision,
    made: s.gameTime,
    assigned: c.id,
    delivered: false,
    claimed: undefined,
    basis: { source: c.id, fact: why, why, choice: next, alternative, at: { x: after.x, y: after.y } },
  });
}
