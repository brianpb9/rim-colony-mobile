import { getColonyIndex } from '../colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES } from '../constants';
import { availableForAssignment } from '../character/journey';
import { applyToolBatch, getAmbientTemperature, getColonyPower } from '../engine';
import { leadership } from '../world/leadership';
import type { GameState } from '../types';
import { findSites } from './projectSites';

type Appliance = 'cooler' | 'heater';
export type CivicIdea = {
  id: string;
  goal: Appliance;
  sponsor: string;
  supportedAt: number;
  losses: number;
  stage: 'supported' | 'building' | 'built' | 'declined';
  reason: string;
  reviewAt: number;
  site?: { x: number; y: number };
  workerId?: string;
  backupId?: string;
  paid?: number;
};

export function appliance(action?: string) {
  return action === 'build_cooler' ? 'cooler' : action === 'build_heater' ? 'heater' : undefined;
}

function losses(s: GameState) {
  return new Set([
    ...(s.memorials ?? []).map((m) => m.id),
    ...s.pawns.filter((p) => p.dead && p.faction === 'colony').map((p) => p.id),
  ]).size;
}

export function needsWarmShelter(s: GameState) {
  if (getAmbientTemperature(s) > 5) return false;
  const crew = s.pawns.filter((p) => p.faction === 'colony' && !p.dead && !p.awayOnExpeditionId);
  const idx = getColonyIndex(s);
  return idx.shelteredBeds < crew.length || !idx.heatTiles.length;
}

export function councilBusy(s: GameState) {
  const idea = s.civicIdea;
  return !!idea && (idea.stage === 'supported' || idea.stage === 'building' || idea.reviewAt > s.gameTime);
}

export function recordIdea(s: GameState, accepted: boolean) {
  const sug = s.pendingSuggestion,
    goal = appliance(sug?.actionKind);
  if (!sug || !goal || councilBusy(s)) return false;
  s.civicIdea = {
    id: sug.id,
    goal,
    sponsor: sug.pawnId,
    supportedAt: s.gameTime,
    losses: losses(s),
    stage: accepted ? 'supported' : 'declined',
    reason: '',
    reviewAt: accepted ? s.gameTime : s.gameTime + 3 * SECONDS_PER_DAY,
  };
  s.pendingSuggestion = null;
  reviewCouncil(s);
  return true;
}

export function assessAppliance(s: GameState, idea: CivicIdea) {
  const { goal } = idea;
  const def = STRUCTURES[goal],
    idx = getColonyIndex(s),
    c = idx.structureCounts;
  const grid = getColonyPower(s);
  const steel = def.cost.steel!;
  const queued = idx.blueprints.reduce(
    (total, t) => total + (t.blueprint ? (STRUCTURES[t.blueprint.structure].powerUse ?? 0) : 0),
    0
  );
  const demand = grid.demand + queued + (def.powerUse ?? 0);
  const solar = (c.solar_panel ?? 0) * 420;
  const batteries = Math.ceil(Math.max(demand / 320, (11 * demand) / 600));
  const panels = Math.ceil((demand * 24) / (420 * 13));
  const people = s.pawns
    .filter(
      (p) =>
        availableForAssignment(s, p) &&
        !p.drafted &&
        !p.mentalBreakType &&
        p.roles.builder &&
        p.priorities?.builder !== 0 &&
        p.hp >= 35 &&
        p.bleeding <= 0 &&
        p.food > 15 &&
        p.rest > 10
    )
    .sort((a, b) => b.skills.construction - a.skills.construction || a.id.localeCompare(b.id));
  const problems: string[] = [];
  const { mayor, steward } = leadership(s);
  const lossCount = losses(s) - idea.losses;
  const crisis =
    s.pendingRaidNegotiation ||
    idx.fireTiles.length ||
    s.pawns.some(
      (p) =>
        !p.dead &&
        (p.faction === 'colony'
          ? p.downed || p.bleeding > 0.35
          : (p.faction === 'raider' || p.faction === 'animal') && !p.downed && !p.fleeing)
    );
  if (crisis) problems.push('Secure camp and treat casualties first.');
  if (lossCount >= 2) problems.push('Reassign work after ' + lossCount + ' deaths.');
  if (goal === 'cooler' && getAmbientTemperature(s) <= 5) problems.push('Keep people warm first.');
  if (s.weather.type === 'solar_flare') problems.push('Wait for the solar flare to pass.');
  if (!s.research.unlocked.electricity) problems.push('Research Electricity.');
  if ((c.solar_panel ?? 0) < panels)
    problems.push('Build ' + (panels - (c.solar_panel ?? 0)) + ' more solar panel(s).');
  if ((c.battery ?? 0) < batteries)
    problems.push('Add ' + (batteries - (c.battery ?? 0)) + ' battery units for the night.');
  const untilDawn = s.hour < 6 ? 6 - s.hour : s.hour > 19 ? 30 - s.hour : 0;
  if (untilDawn && grid.storedWh < untilDawn * demand) problems.push('Wait for daylight or charge the batteries.');
  if (s.resources.steel < steel) problems.push('Gather ' + Math.ceil(steel - s.resources.steel) + ' steel.');
  if (!people.length) problems.push('Assign a rested builder.');
  if (c[goal] || idx.blueprints.some((t) => t.blueprint?.structure === goal))
    problems.push('Already built or planned.');
  const site = findSites(s, goal, 18)[0];
  if (!site) problems.push('Clear one accessible tile in a sheltered room.');
  return {
    grid,
    demand,
    solar,
    steel,
    site,
    worker: people[0],
    backup: people[1],
    problems,
    leader: steward ?? mayor,
    lossCount,
  };
}

export function reviewCouncil(s: GameState) {
  const idea = s.civicIdea;
  if (!idea || idea.stage === 'built' || idea.stage === 'declined' || s.gameTime < idea.reviewAt) return;
  idea.reviewAt = s.gameTime + 3;
  const idx = getColonyIndex(s);
  if (idx.structureCounts[idea.goal]) {
    idea.stage = 'built';
    idea.reason = 'Construction finished.';
    idea.reviewAt = s.gameTime + SECONDS_PER_DAY;
  } else if (idx.blueprints.some((t) => t.blueprint?.structure === idea.goal)) {
    idea.stage = 'building';
    idea.reason = 'Construction in progress.';
  } else {
    idea.stage = 'supported';
    idea.reason = assessAppliance(s, idea).problems.join(' ');
  }
}

export function answerCouncil(
  s: GameState,
  id: string,
  action: 'review' | 'decline' | 'approve',
  x?: number,
  y?: number
) {
  const idea = s.civicIdea;
  if (!idea || idea.id !== id || idea.stage !== 'supported') return false;
  if (action === 'decline') {
    idea.stage = 'declined';
    idea.reviewAt = s.gameTime + 3 * SECONDS_PER_DAY;
    return true;
  }
  if (action === 'review') {
    idea.losses = losses(s);
    idea.reviewAt = s.gameTime;
    reviewCouncil(s);
    return true;
  }
  // Always re-quote immediately. A stale tap must not buy a different site.
  const { site, worker, backup, steel, problems } = assessAppliance(s, idea);
  if (problems.length || !site || site.x !== x || site.y !== y) return false;
  if (!applyToolBatch(s, [site], { category: 'build', structure: idea.goal }).placed) return false;
  s.tiles[site.y][site.x].blueprint!.projectId = idea.id;
  Object.assign(idea, {
    stage: 'building',
    site,
    workerId: worker.id,
    backupId: backup?.id,
    paid: steel,
    reason: 'Construction in progress.',
  });
  return true;
}
