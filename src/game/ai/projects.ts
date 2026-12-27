// Shared by Council, HUD and the simulation. Proposals are quotes, never resources.
// At most one job can reserve future timber. Once paid, the blueprint is the receipt.
import { getColonyIndex, markGridDirty, isTileEnclosed } from '../colonyIndex';
import { ROOM_PREFABS, STRUCTURES, TREE_WOOD, SECONDS_PER_DAY } from '../constants';
import { addAlert, addThought, applyToolBatch, canAfford, getAmbientTemperature, prefabCost } from '../engine';
import { addPawnMemory, setSpeechBubble } from '../social/social';
import { isResting } from '../character/rest';
import { isAtCamp, availableForAssignment } from '../character/journey';
import { getRolePriority, isScheduleSleepHour } from './utility';
import { newAutonomy, projectLabel, type Goal, type Point, type Policy, type Project } from './planTypes';
import { accessibleDesk, accessibleDorm, findSites, housingShape, safeTrees, validSite, withinArea } from './projectSites';
import type { GameState, Pawn } from '../types';

const cabin = ROOM_PREFABS.find(p => p.id === 'cabin_4x4')!;
const dorm = ROOM_PREFABS.find(p => p.id === 'dorm_3bed')!;
const desk = [{ dx: 0, dy: 0, structure: 'research_bench' as const }];
const cells = (p: Project) => p.goal === 'dorm' ? housingShape(p.housing).cells : p.goal === 'desk' ? desk : [];
const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
const get = (s: GameState, p: Point) => s.tiles[p.y]?.[p.x];
const data = (s: GameState) => (s.autonomy ??= newAutonomy('manual'));
export const policyFor = (s: GameState) => s.autonomy?.policy ?? newAutonomy('manual').policy;
const mode = (pol: Policy, goal: Goal) => pol.overrides[goal] ?? pol.mode;
const alive = (p: Pawn) => p.faction === 'colony' && !p.dead;
function home(s: GameState) {
  return s.pawns.filter(
    (p) => alive(p) && isAtCamp(p) && !s.activeExpeditions?.some((e) => e.pawnIds.includes(p.id))
  );
}

export function focusProject(s: GameState) {
  const list = s.autonomy?.projects ?? [];
  if (getAmbientTemperature(s) <= 5) {
    const shelter = list.find(p => p.goal === 'dorm' &&
      ['building','gathering','proposed','blocked'].includes(p.status));
    if (shelter) return shelter;
  }
  return (
    list.find((p) => !['cancelled', 'used', 'operational', 'paused'].includes(p.status)) ??
    list.find((p) => p.status === 'operational') ??
    list.find((p) => p.status === 'paused') ??
    list.find((p) => p.status === 'used')
  );
}

function note(s: GameState, p: Project, message: string) {
  const a = data(s);
  a.log.unshift(`D${s.day} · ${projectLabel(p)} · ${message}`);
  a.log.length = Math.min(12, a.log.length);
  p.version++;
  a.serial++;
}

function missingBeds(s: GameState) {
  const i = getColonyIndex(s);
  return Math.max(0, s.pawns.filter(alive).length - i.shelteredBeds - i.blueprintBeds);
}

function need(s: GameState, goal: Goal) {
  const i = getColonyIndex(s);
  if (goal === 'dorm') return missingBeds(s) > 0;
  if (goal === 'desk')
    return (
      !i.structureCounts.research_bench && !i.blueprints.some((t) => t.blueprint?.structure === 'research_bench')
    );
  return true;
}

const warmth = 'Wait for warmth or light a fire.';

function exposedResident(s: GameState) {
  if (getAmbientTemperature(s) > 3) return;
  const {heatTiles} = getColonyIndex(s);
  return home(s).find(c => !isTileEnclosed(s, c.x, c.y) && !heatTiles.some(h => Math.hypot(h.x + .5 - c.x, h.y + .5 - c.y) <= h.radius));
}

export function recordTimber(s: GameState, tile: Point) {
  const p = s.autonomy?.projects.find(p => p.status === 'gathering' && p.trees.some(t => same(t, tile)));
  if (p) p.deliveredWood = (p.deliveredWood ?? 0) + TREE_WOOD;
}

// Current schedule presets overlap at midnight or noon. This is capacity,
// never evidence that someone actually slept or that a reserved bed is free.
function sleepCapacity(s: GameState, beds: number) {
  const people = home(s);
  if (people.length <= beds || !beds) return;
  const peak = Math.max(...[0, 12].map(hour => people.filter(p => isScheduleSleepHour(p, hour)).length));
  if (peak > beds) return `${peak} sleep schedules overlap with only ${beds} sheltered ${beds === 1 ? 'bed' : 'beds'}.`;
  if (people.some(p => p.downed || p.rest < 60)) return 'Staggered shifts fit, but someone still needs rest.';
  return 'Our shifts fit the existing beds and everyone at camp has at least 60% rest. An extra bed would be a spare.';
}

// Before payment, only trees still standing count as incoming. After payment
// the receipt stays fixed even if another job changes the stockpile.
export function planFacts(s: GameState, p: Project) {
  const idx = getColonyIndex(s);
  const cost = p.cost.wood;
  const incoming = p.paid ? p.deliveredWood ?? 0 :
    p.trees.filter(pt => get(s, pt)?.natural === 'tree').length * TREE_WOOD;
  const stock = p.paid ? p.woodLeft + cost - incoming : Math.floor(s.resources.wood);
  const reserve = p.paid ? p.approvedReserve ?? Math.max(0, p.target - cost) : policyFor(s).reserve;
  const beds = cells(p).filter(c => c.structure === 'bed').length;
  const inside = p.paid && beds ? footprint(s, p).filter(({tile,expected}) =>
    expected === 'bed' && tile?.structure?.type === 'bed' && isTileEnclosed(s, tile.x, tile.y)).length : 0;
  const stillNeeded = Math.max(0, s.pawns.filter(alive).length - idx.shelteredBeds - (beds - inside));
  const coldPawn = exposedResident(s);
  const fire = (idx.structureTiles.campfire ?? [])[0] ?? idx.blueprints.find(t => t.blueprint?.structure === 'campfire');
  return { stock, incoming, cost, remaining: stock + incoming - cost, reserve, beds, stillNeeded, coldPawn, fire,
    shiftNote: p.goal === 'dorm' && !p.paid ? sleepCapacity(s, idx.shelteredBeds) : undefined,
    canBuildFire: !fire && canAfford(s, STRUCTURES.campfire.cost),
    users: s.pawns.filter(c => p.usedBy.includes(c.id)) };
}

function danger(s: GameState): string | undefined {
  if (
    s.pendingRaidNegotiation ||
    s.pawns.some((p) => (p.faction === 'raider' || p.faction === 'animal') && !p.dead && !p.downed && !p.fleeing)
  )
    return 'Hostiles nearby. Secure the camp first.';
  if (getColonyIndex(s).fireTiles.length) return 'Put out the fire first.';
  const residents = home(s);
  if (residents.some((p) => p.downed || p.hp < 35 || p.bleeding > 0.35)) return 'Someone needs urgent care.';
  if (residents.some((p) => p.food < 15)) return 'Feed the crew first.';
  if (exposedResident(s)) return warmth;
  if (getAmbientTemperature(s) >= 40) return 'Wait for the heat to ease.';
}

function candidates(s: GameState, task: 'builder' | 'grower' | 'researcher') {
  const skill = task === 'builder' ? 'construction' : task === 'grower' ? 'growing' : 'intellectual';
  return home(s)
    .filter(
      (p) =>
        availableForAssignment(s, p) &&
        !p.drafted &&
        p.hp >= 35 &&
        p.bleeding <= 0.35 &&
        p.mentalBreakUntil <= s.gameTime &&
        getRolePriority(p, task) > 0
    )
    .sort((a, b) => b.skills[skill] - a.skills[skill] || getRolePriority(a, task) - getRolePriority(b, task));
}

function projectCost(p: Project) {
  const cost = p.goal === 'dorm'
    ? p.housing === 'bed' ? STRUCTURES.bed.cost : prefabCost(p.housing === 'cabin' ? cabin : dorm)
    : p.goal === 'desk' ? STRUCTURES.research_bench.cost : {};
  return { wood: cost.wood ?? 0, steel: cost.steel ?? 0 };
}

function quote(s: GameState, p: Project) {
  const { radius, reserve } = policyFor(s);
  const { goal } = p;
  if (goal === 'dorm') {
    const missing = missingBeds(s);
    p.housing = missing <= 2 && findSites(s, 'bed', radius).length ? 'bed' : missing === 1 ? 'cabin' : undefined;
  }
  p.total = cells(p).length;
  p.cost = projectCost(p);
  if (goal !== 'wood') {
    p.target = p.cost.wood + reserve;
    p.sites = findSites(s, p.housing ?? goal, radius);
    if (!p.site || !validSite(s, p.housing ?? goal, p.site, radius)) p.site = p.sites[0];
    else if (!p.sites.some((pt) => same(pt, p.site!))) p.sites.unshift(p.site);
  }
  const count = Math.max(0, Math.ceil((p.target - s.resources.wood) / TREE_WOOD));
  p.trees = count ? safeTrees(s, radius).slice(0, count) : [];
  p.woodLeft = Math.floor(s.resources.wood) + p.trees.length * TREE_WOOD - p.cost.wood;
  const builder = candidates(s, 'builder')[0],
    cutter = candidates(s, 'grower')[0];
  p.crew = [
    ...new Set([...(count && cutter ? [cutter.id] : []), ...(goal !== 'wood' && builder ? [builder.id] : [])]),
  ];
  p.ownerId = p.crew[0] ?? p.proposerId;
  p.reason =
    goal === 'wood'
      ? `Let's bring our timber supply up to ${p.target} wood.`
      : goal === 'desk'
        ? 'Give us a desk and we can start researching here at camp.'
        : p.housing === 'bed' ? 'We have room indoors. Can we add one bed?'
        : p.housing === 'cabin' ? 'We need one sheltered bed. Can we build a cabin?'
        : (getColonyIndex(s).totalBeds === 0
            ? 'We need somewhere to sleep. '
            : 'We need more beds. ') +
          (count === 1 && p.trees.length && getColonyIndex(s).structureCounts.campfire
            ? 'One tree gets us a dorm by the fire.'
            : 'Can we build a dorm?');
  p.blocked =
    danger(s) ||
    (goal !== 'wood' && !p.site
      ? 'No clear site. Free a plot or widen the work area.'
      : goal !== 'wood' && !builder
        ? 'Enable Build for an available settler.'
        : s.resources.steel < p.cost.steel
          ? `Need ${Math.ceil(p.cost.steel - s.resources.steel)} more steel. Mine or trade first.`
          : count && !cutter
            ? 'Enable Grow for an available woodcutter.'
            : count > p.trees.length
              ? 'Not enough safe trees. Widen the area or trade for wood.'
              : data(s).projects.some((other) => other !== p && other.status === 'gathering')
                ? 'Timber is reserved. Waiting for the current delivery.'
                : undefined);
  p.status = p.blocked ? 'blocked' : 'proposed';
  p.retryAt = s.gameTime + (p.blocked ? 5 : 3);
}

function create(s: GameState, goal: Goal, target = policyFor(s).woodTarget) {
  const a = data(s);
  const team = home(s);
  const suggested =
    goal === 'desk' && s.pendingSuggestion?.actionKind === 'build_desk'
      ? team.find((c) => c.id === s.pendingSuggestion?.pawnId)
      : undefined;
  const lead =
    suggested ??
    candidates(s, goal === 'desk' ? 'researcher' : goal === 'wood' ? 'grower' : 'builder')[0] ??
    team[0];
  if (!lead) return;
  const p: Project = {
    id: `project-${++a.serial}`,
    version: 1,
    goal,
    proposerId: lead.id,
    ownerId: lead.id,
    beneficiaryIds: team.map((c) => c.id),
    reason: '',
    status: 'proposed',
    sites: [],
    trees: [],
    marked: [],
    cost: { wood: 0, steel: 0 },
    woodLeft: 0,
    target,
    paid: false,
    usedBy: [],
    completed: 0,
    total: 0, // quote chooses the footprint and sets the count
    retryAt: 0,
  };
  a.projects = [p, ...a.projects.filter((old) => old.goal !== goal)];
  quote(s, p);
  if (suggested) s.pendingSuggestion = null;
  return p;
}

export function requestPlan(s: GameState, goal: Goal): string {
  const a = data(s);
  const existing = a.projects.find((p) => p.goal === goal && !['cancelled', 'used'].includes(p.status));
  if (existing) {
    if (goal === 'desk' && s.pendingSuggestion?.actionKind === 'build_desk') s.pendingSuggestion = null;
    a.projects = [existing, ...a.projects.filter((p) => p !== existing)];
    if (existing.deferred) {
      existing.deferred = false;
      quote(s, existing);
      note(s, existing, 'Reopened');
    }
    return existing.blocked ?? 'Plan selected.';
  }
  if (!need(s, goal)) return 'Already built or planned.';
  const p = create(s, goal);
  return p ? (p.blocked ?? 'Plan ready for review.') : 'No one is at camp.';
}

function release(s: GameState, p: Project, keep: Point[] = []) {
  // Never revoke the player's pre-existing orders.
  for (const pt of p.marked) {
    if (!keep.some((k) => same(k, pt)) && get(s, pt)?.designation === 'chop') {
      get(s, pt).designation = 'none';
      markGridDirty(s);
    }
  }
  p.marked = p.marked.filter((t) => keep.some((k) => same(k, t)));
}

function invalidate(s: GameState, p: Project, reason: string) {
  release(s, p);
  p.decision = undefined;
  p.permissionId = undefined;
  quote(s, p);
  note(s, p, reason);
  return reason;
}

function begin(s: GameState, p: Project, authority: 'player' | 'delegate') {
  if (p.goal !== 'wood' && !need(s, p.goal)) return stop(s, p, 'Already built or planned.');
  const original = { site: p.site, trees: p.trees, cost: p.cost, target: p.target };
  quote(s, p);
  if (p.blocked) {
    note(s, p, p.blocked);
    return p.blocked;
  }
  if (
    (original.site && (!p.site || !same(original.site, p.site))) ||
    original.target !== p.target ||
    original.cost.steel !== p.cost.steel ||
    original.cost.wood !== p.cost.wood ||
    p.trees.some((t) => !original.trees.some((old) => same(t, old)))
  ) {
    note(s, p, 'Quote changed');
    return 'Conditions changed. Review the updated plan.';
  }
  p.permissionId = p.id + '-' + p.version;
  p.decision = authority;
  p.approvedAt = s.gameTime;
  p.approvedReserve = policyFor(s).reserve;
  p.deliveredWood = 0;
  p.treeLimit = p.trees.length;
  p.suspended = undefined;
  if (!p.announced && p.goal !== 'wood') {
    const lead = home(s).find((c) => c.id === p.proposerId);
    if (lead) {
      addThought(lead, 'roof_approved', 'My plan was approved', 2, 90, s.gameTime);
      setSpeechBubble(lead, '⚒', s.gameTime, 4, 'Let’s build!');
      p.trust = 1;
    }
    p.announced = true;
  }
  p.status = 'gathering';
  for (const t of p.trees) {
    if (get(s, t).designation === 'none' && applyToolBatch(s, [t], { category: 'orders', action: 'chop' }).placed)
      p.marked.push(t);
  }
  note(s, p, authority === 'player' ? 'Approved by you' : 'Approved by policy');
  return advance(s, p);
}

function advance(s: GameState, p: Project) {
  if (p.goal !== 'wood' && !need(s, p.goal)) return stop(s, p, 'Already built or planned.');
  const pol = policyFor(s);
  // A save may have been authorized under another balance revision.
  const price = projectCost(p);
  if (price.wood !== p.cost.wood || price.steel !== p.cost.steel)
    return invalidate(s, p, 'Cost changed. Review the new price.');
  if (
    !p.permissionId ||
    !p.decision ||
    p.target < p.cost.wood + (p.goal === 'wood' ? 0 : pol.reserve) ||
    (p.decision === 'delegate' && mode(pol, p.goal) !== 'delegate')
  )
    return invalidate(s, p, 'Permission changed. Review the plan.');
  const count = Math.max(0, Math.ceil((p.target - s.resources.wood) / TREE_WOOD));
  // A crisis suspends only this plan's own marks. Re-open the same safe trees,
  // never an unapproved replacement, once the danger has passed.
  const remaining = p.trees.filter(
    (pt) =>
      get(s, pt)?.natural === 'tree' &&
      (get(s, pt).designation === 'chop' || p.suspended?.some((x) => same(x, pt)))
  );
  p.suspended = undefined;
  p.blocked = undefined;
  if (count > (p.treeLimit ?? 0) || count > remaining.length || s.resources.steel < p.cost.steel)
    return invalidate(s, p, 'Stock changed. Review the new cost.');
  const crew = candidates(s, count ? 'grower' : 'builder');
  if (p.goal !== 'wood' && (!p.site || !validSite(s, p.housing ?? p.goal, p.site, pol.radius)))
    return invalidate(s, p, 'Site changed. Review the new location.');
  if (count) {
    if (!crew.length) return invalidate(s, p, 'Waiting for a woodcutter.');
    const safe = safeTrees(s, pol.radius);
    const selected = remaining.slice(0, count);
    if (selected.some((pt) => !safe.some((t) => same(t, pt))))
      return invalidate(s, p, 'Route changed. Review the new trees.');
    release(s, p, selected);
    for (const t of selected) {
      if (
        get(s, t).designation === 'none' &&
        applyToolBatch(s, [t], { category: 'orders', action: 'chop' }).placed
      )
        p.marked.push(t);
    }
    p.ownerId = crew[0].id;
    p.trees = selected;
    return 'Gathering wood.';
  }
  release(s, p);
  p.trees = [];
  if (p.goal === 'wood') {
    p.status = 'used';
    for (const other of data(s).projects)
      if (other.status === 'blocked' || other.status === 'proposed') other.retryAt = 0;
    note(s, p, `${Math.floor(s.resources.wood)} wood in stock`);
    return 'Timber target reached.';
  }
  if (!crew.length || !p.site) return invalidate(s, p, 'Waiting for a builder.');
  p.ownerId = crew[0].id;
  // The engine validates the whole footprint, charges once and creates one undo batch.
  const result = applyToolBatch(
    s,
    [p.site],
    p.goal === 'dorm'
      ? p.housing === 'bed' ? { category: 'build', structure: 'bed' }
        : { category: 'prefab', prefab: p.housing === 'cabin' ? 'cabin_4x4' : 'dorm_3bed' }
      : { category: 'build', structure: 'research_bench' }
  );
  if (!result.placed) return invalidate(s, p, 'Could not place the plan. Review the site.');
  for (const cell of cells(p)) {
    const bp = s.tiles[p.site.y + cell.dy][p.site.x + cell.dx].blueprint!;
    bp.projectId = p.id;
  }
  p.paid = true;
  for (const other of data(s).projects) if (other !== p) other.retryAt = other.deferred ? other.retryAt : 0;
  p.status = 'building';
  p.woodLeft = Math.floor(s.resources.wood);
  note(s, p, `Paid ${p.cost.wood} wood${p.cost.steel ? ' and ' + p.cost.steel + ' steel' : ''}`);
  return 'Construction started.';
}

function footprint(s: GameState, p: Project) {
  if (!p.site) return [];
  return cells(p).map((c) => ({
    tile: s.tiles[p.site!.y + c.dy]?.[p.site!.x + c.dx],
    expected: c.structure,
  }));
}

function stop(s: GameState, p: Project, reason: string, refund = false) {
  release(s, p);
  for (const { tile } of footprint(s, p)) {
    if (tile?.blueprint?.projectId !== p.id) continue;
    if (refund) applyToolBatch(s, [tile], { category: 'orders', action: 'cancel' });
    else delete tile.blueprint.projectId;
  }
  p.status = 'cancelled';
  p.blocked = undefined;
  note(s, p, reason);
  return reason;
}

type Action = 'approve' | 'later' | 'move' | 'cancel' | 'takeover' | 'resume';
export function planAction(s: GameState, id: string, version: number, action: Action): string {
  const p = data(s).projects.find((item) => item.id === id);
  if (!p || p.version !== version || ['used', 'operational', 'cancelled'].includes(p.status))
    return 'That plan is no longer current.';
  if (action === 'cancel') return stop(s, p, 'Cancelled. Only unfinished work was refunded.', true);
  if (action === 'takeover') return stop(s, p, 'Manual control. Existing blueprints kept.');
  if (action === 'resume' && p.status === 'paused') {
    p.deferred = false;
    if (p.paid) {
      p.decision = 'player';
      p.status = 'building';
      p.blocked = danger(s);
    } else quote(s, p);
    note(s, p, 'Reopened');
    return p.blocked ?? (p.paid ? 'Construction resumed.' : 'Review the plan.');
  }
  if (action === 'move' && p.status === 'gathering' && p.goal !== 'wood' && p.site) {
    const { radius } = policyFor(s);
    const sites = findSites(s, p.housing ?? p.goal, radius);
    const next = sites[(sites.findIndex((pt) => same(pt, p.site!)) + 1) % sites.length];
    if (!next || same(next, p.site)) return 'No other safe site. Current plan kept.';
    p.sites = sites;
    p.site = next;
    p.decision = 'player';
    p.permissionId = p.id + '-' + p.version;
    note(s, p, 'Site moved while gathering');
    return 'Site moved.';
  }
  if (p.paid || (p.status !== 'proposed' && p.status !== 'blocked')) return 'Plan already handled.';
  if (action === 'later') {
    p.status = 'paused';
    p.deferred = true;
    p.retryAt = s.gameTime + SECONDS_PER_DAY;
    note(s, p, 'Deferred for one day');
    return 'We’ll ask again tomorrow.';
  }
  if (action === 'move') {
    const index = p.sites.findIndex((t) => p.site && same(t, p.site));
    p.site = p.sites[(index + 1) % p.sites.length];
    quote(s, p);
    note(s, p, 'Site changed');
    return p.blocked ?? 'Location updated.';
  }
  if (action === 'approve') return begin(s, p, 'player');
  return 'Review the plan.';
}

export function approveDeskSuggestion(s: GameState) {
  requestPlan(s, 'desk');
  const p = data(s).projects.find((item) => item.goal === 'desk');
  if (!p || p.status !== 'proposed') return false;
  planAction(s, p.id, p.version, 'approve');
  return !!p.decision;
}

export function gatherWood(s: GameState, target?: number) {
  const focus = focusProject(s);
  const needForPlan = focus && !focus.paid && focus.status === 'proposed' ? focus.target : 0;
  const amount = target ?? Math.max(needForPlan, policyFor(s).woodTarget);
  if (data(s).projects.some((p) => p.status === 'gathering')) return 'Timber is already on the way.';
  if (s.resources.wood >= amount) return 'Wood target reached. Change it in Policies.';
  const p = create(s, 'wood', amount);
  if (!p) return 'No one is at camp.';
  return begin(s, p, 'player');
}

export function setPolicy(s: GameState, patch: Partial<Policy>) {
  const a = data(s);
  const prev = a.policy;
  const pol = (a.policy = { ...prev, ...patch });
  a.serial++;
  a.nextCheck = 0;
  for (const p of a.projects) {
    if (['used', 'operational', 'cancelled'].includes(p.status)) continue;
    const next = mode(pol, p.goal);
    const changed = mode(prev, p.goal) !== next;
    const limits =
      prev.radius !== pol.radius ||
      (p.goal === 'wood' ? prev.woodTarget !== pol.woodTarget : prev.reserve !== pol.reserve);
    if (!changed && !limits) continue;
    if (p.goal === 'wood' && prev.woodTarget !== pol.woodTarget) p.target = pol.woodTarget;
    const outside =
      p.paid &&
      prev.radius !== pol.radius &&
      footprint(s, p).some(({ tile }) => !tile || !withinArea(s, tile, pol.radius));
    if (
      outside ||
      (changed && (next === 'manual' || (p.decision === 'delegate' && next !== 'delegate'))) ||
      (limits && p.decision && !p.paid && next !== 'delegate')
    ) {
      release(s, p);
      p.deferred = false;
      p.status = 'paused';
      p.blocked = 'Policy changed. Resume or take over.';
    } else if (!p.paid && (p.status !== 'paused' || (changed && next !== 'manual' && !p.deferred))) {
      release(s, p);
      p.decision = undefined;
      quote(s, p);
    }
    note(s, p, 'Policy updated');
  }
}

function finish(s: GameState, p: Project) {
  p.status = 'operational';
  p.blocked = undefined;
  const team = home(s);
  const lead = team.find((c) => c.id === p.proposerId);
  const builders = footprint(s, p).map(({ tile }) => tile.structure?.history?.builtById);
  const helper = team.find((c) => c !== lead && builders.includes(c.id));
  const memory = helper
    ? `${helper.name} helped me finish the ${projectLabel(p).toLowerCase()}.`
    : `We finished the ${projectLabel(p).toLowerCase()} I asked for.`;
  if (lead) {
    addPawnMemory(s, lead, {
      kind: 'chat',
      summary: memory,
      otherId: helper?.id,
      otherName: helper?.name,
      opinionDelta: helper ? 5 : 0,
      moodDelta: 4,
    });
    addThought(lead, 'plan_kept', 'My plan became real', 4, 180, s.gameTime);
    p.trust = (p.trust ?? 0) + 3;
    setSpeechBubble(lead, '♥', s.gameTime, 5, helper ? `Thanks, ${helper.name}!` : 'We did it!');
  }
  const outcome = lead ? `${lead.name}: “${memory}”` : `${projectLabel(p)} is ready.`;
  note(s, p, outcome);
  addAlert(s, `${projectLabel(p)} ready`, outcome, 'good', p.site?.x, p.site?.y,
    {projectId: p.id, actorId: p.proposerId});
}

function inspect(s: GameState, p: Project) {
  const parts = footprint(s, p);
  if (!p.site || !parts.length) return stop(s, p, 'Missing site. Returned to manual control.');
  const finished = parts.filter(
    ({ tile, expected }) =>
      tile?.structure?.type === expected || (expected === 'wood_wall' && tile?.structure?.type === 'door')
  );
  if (parts.some((part) => !finished.includes(part) && part.tile?.blueprint?.projectId !== p.id))
    return stop(s, p, 'Layout changed. Remaining work is manual.');
  p.completed = finished.length;
  if (p.completed < p.total) {
    const builders = candidates(s, 'builder');
    p.blocked = builders.length ? undefined : 'Waiting for a builder. Check work priorities.';
    const working = builders.filter(
      (c) =>
        c.job.type === 'build' && parts.some(({ tile }) => tile.x === c.job.targetX && tile.y === c.job.targetY)
    );
    p.crew = (working.length ? working : builders).map((c) => c.id);
    p.ownerId = p.crew[0] ?? p.ownerId;
    return;
  }
  if (p.status === 'building') {
    const ready =
      p.goal === 'desk'
        ? accessibleDesk(s, p.site)
        : accessibleDorm(s, p.site, p.housing) &&
          parts.every(({ tile, expected }) => expected !== 'bed' || isTileEnclosed(s, tile.x, tile.y));
    if (!ready) {
      p.blocked = 'Check access and enclosure at the site.';
      return;
    }
    finish(s, p);
  }
  if (p.goal === 'dorm') {
    for (const c of home(s)) {
      if (
        isResting(c) &&
        !p.usedBy.includes(c.id) &&
        parts.some(
          ({ tile, expected }) => expected === 'bed' && tile.x === c.job.targetX && tile.y === c.job.targetY
        )
      ) {
        p.usedBy.push(c.id);
        note(s, p, `${c.name} settled in`);
      }
    }
    if (p.usedBy.length >= (p.housing ? 1 : 3)) {
      p.status = 'used';
      const names = p.usedBy.map((id) => s.pawns.find((c) => c.id === id)?.name).filter(Boolean);
      addAlert(
        s,
        'First night under cover',
        p.housing ? names.join(', ') + ' slept in the new bed.' : names.join(', ') + ' have slept in the dorm.',
        'good',
        p.site.x,
        p.site.y,
        {projectId: p.id, actorId: p.proposerId}
      );
    }
  }
}

// Called only after the engine actually credits research points.
export function recordDeskUse(s: GameState, researcher: Pawn, x: number, y: number) {
  const p = s.autonomy?.projects.find(
    (p) =>
      p.goal === 'desk' &&
      p.paid &&
      (p.status === 'building' || p.status === 'operational') &&
      p.site?.x === x &&
      p.site.y === y
  );
  if (!p) return;
  if (p.status === 'building') inspect(s, p);
  if (p.status !== 'operational') return;
  p.status = 'used';
  p.usedBy.push(researcher.id);
  note(s, p, `${researcher.name} started researching`);
}

function refresh(s: GameState, p: Project) {
  const key = () => JSON.stringify([p.status, p.site, p.trees, p.blocked, p.woodLeft, p.proposerId, p.housing]);
  const before = key();
  quote(s, p);
  if (!home(s).some((c) => c.id === p.proposerId)) p.proposerId = p.ownerId;
  if (before !== key()) note(s, p, p.blocked ?? 'Plan updated');
}

export function stepProjects(s: GameState) {
  const arc = s.campLife?.arc;
  if (arc && !arc.hidden && ['cooking','decide','deliver','recover','promise'].includes(arc.stage) &&
      s.gameTime-arc.started < 60 && !s.autonomy?.projects.length) return;
  const a = s.autonomy;
  if (!a || s.gameTime < a.nextCheck || s.gameOver || s.victory) return;
  a.nextCheck = s.gameTime + 0.55;
  const crisis = danger(s);
  for (const p of a.projects) {
    if (p.status === 'cancelled') continue;
    // A fourth resident does not have to wait until all three original residents
    // sleep. Keep the result briefly visible before offering a separate quote.
    const needExtension = p.goal === 'dorm' && p.status === 'operational' && missingBeds(s) > 0 &&
      !s.alerts.some(a => a.projectId === p.id && s.gameTime - a.createdAt < 12);
    if (p.status === 'used' || needExtension) {
      if (p.paid && need(s, p.goal)) {
        // A fulfilled plan is distinct from a cancellation. Growth or destruction
        // can create another need, which requires its own fresh authorization.
        note(s, p, 'The crew needs a new plan.');
        a.projects = a.projects.filter((old) => old !== p);
      }
      continue;
    }
    if (!p.paid && !need(s, p.goal)) {
      stop(s, p, 'Already built or planned.');
      continue;
    }
    if (p.status === 'paused' && (!p.deferred || p.retryAt > s.gameTime)) continue;
    if (p.status !== 'operational' && !home(s).some(c => c.id === p.ownerId)) {
      const role = p.status === 'gathering' || p.goal === 'wood' ? 'grower' : 'builder';
      const successor = candidates(s, role)[0];
      if (successor) {
        p.ownerId = successor.id;
        p.crew = [successor.id];
        if (!p.announced && !home(s).some(c => c.id === p.proposerId)) p.proposerId = successor.id;
        note(s, p, successor.name + ' took over the work.');
      }
    }
    if (p.status === 'operational' && !crisis) p.blocked = undefined;
    if (crisis) {
      if (p.status === 'gathering' && !p.suspended) {
        p.suspended = p.marked.slice();
        release(s, p);
      }
      if (p.blocked !== crisis) {
        p.blocked = crisis;
        note(s, p, crisis);
      }
      continue;
    }
    if (p.paid) inspect(s, p);
    else if (p.status === 'gathering') advance(s, p);
    else if (p.retryAt <= s.gameTime || p.status === 'paused' || p.blocked === warmth) {
      p.deferred = false;
      refresh(s, p);
    }
  }
  if ((crisis && crisis !== warmth) || !home(s).length) return;
  const pol = a.policy;
  const active = (goal: Goal) => a.projects.find((p) => p.goal === goal);
  const delegated = (goal: Goal) => mode(pol, goal) === 'delegate';
  // Keep a single unpaid reservation. A second project can only draw from
  // inventory after the first has converted its claim into paid blueprints.
  if (a.projects.some((p) => p.status === 'gathering')) return;
  if (!active('dorm') && mode(pol, 'dorm') !== 'manual' && need(s, 'dorm')) create(s, 'dorm');
  if (crisis) return; // A cold crew may ask for shelter, never start a new order.
  const old = active('wood');
  if (delegated('wood') && s.resources.wood < pol.woodTarget && (!old || old.status === 'used')) create(s, 'wood');
  const dormBuilding = active('dorm')?.status === 'building';
  const shelterFirst = getAmbientTemperature(s) <= 5 && (missingBeds(s) > 0 || dormBuilding);
  if (
    !dormBuilding && !shelterFirst &&
    !active('desk') &&
    mode(pol, 'desk') !== 'manual' &&
    need(s, 'desk') &&
    (getColonyIndex(s).shelteredBeds >= s.pawns.filter(alive).length ||
      s.pendingSuggestion?.actionKind === 'build_desk')
  )
    create(s, 'desk');
  const next = a.projects.find(p => p.status === 'proposed' && delegated(p.goal) && !p.blocked &&
    (!shelterFirst || p.goal !== 'desk'));
  if (next) begin(s, next, 'delegate');
}
